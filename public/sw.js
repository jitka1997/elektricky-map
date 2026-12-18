/* Offline caching for the Električky PWA.
   - Same-origin app shell (pages + static assets). Every page is saved ahead
     of time (see warm), so switching pages works offline even for a page you
     haven't opened yet.
   - Images (cross-origin too): Google avatars and OpenStreetMap tiles you've
     already viewed, so they show offline. Firestore and other cross-origin
     requests are left untouched (Firestore has its own IndexedDB cache).
   - Next.js's own page requests (switching pages inside the app) are left
     untouched too: Next.js keeps them itself (see next.config.ts). */
// v2: v1 also held Next.js page requests, which after a deploy reloaded the app.
const SHELL_CACHE = 'elektricky-shell-v2'
const IMAGE_CACHE = 'elektricky-img-v1'
const KEEP = [SHELL_CACHE, IMAGE_CACHE]

// The app's pages. Offline, Next.js can't fetch the page you switch to and
// loads it as a whole page instead, so each one needs a saved copy.
const PAGES = ['/', '/history', '/plans', '/stats', '/profile', '/login']

// Saves every page and the scripts, styles and fonts it starts with, so a
// page works offline without having been opened before. Runs when the worker
// installs and each time the app opens online (ServiceWorkerRegister), at
// most every 10 minutes, so pages from a new deploy replace old ones.
let lastWarm = 0
const warm = async () => {
  if (Date.now() - lastWarm < 10 * 60 * 1000) return
  lastWarm = Date.now()
  const cache = await caches.open(SHELL_CACHE)
  await Promise.all(
    PAGES.map(async (path) => {
      try {
        const response = await fetch(path, { cache: 'no-cache' })
        if (!response.ok) return
        const html = await response.clone().text()
        // In tags (/_next/static/…) and in Next.js's inline data
        // (static/chunks/…).
        const assets = new Set(
          [
            ...html.matchAll(
              /(?:\/_next\/)?static\/(?:chunks|media)\/[\w.~-]+/g
            ),
          ].map(([match]) => '/_next/' + match.replace(/^\/_next\//, ''))
        )
        await Promise.all(
          [...assets].map(async (url) => {
            // File names change with every build, so a saved one is current.
            if (await cache.match(url, { ignoreSearch: true })) return
            const asset = await fetch(url)
            if (asset.ok) await cache.put(url, asset)
          })
        )
        // Only once its files are saved, so the page can really start.
        await cache.put(path, response)
      } catch {
        // Offline or a failed download: keep the copies we have.
      }
    })
  )
}

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(warm())
})

self.addEventListener('message', (event) => {
  if (event.data === 'warm') event.waitUntil(warm())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter((key) => !KEEP.includes(key))
          .map((key) => caches.delete(key))
      )
      await self.clients.claim()
    })()
  )
})

// Cache-first for images (works for cross-origin/opaque responses too). Once an
// avatar or map tile has loaded, it's served from cache — including offline.
const imageCacheFirst = async (request) => {
  const cache = await caches.open(IMAGE_CACHE)
  const cached = await cache.match(request)
  if (cached) return cached
  try {
    const response = await fetch(request)
    if (response && (response.ok || response.type === 'opaque')) {
      cache.put(request, response.clone())
    }
    return response
  } catch {
    return cached || Response.error()
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  // Images (avatars, tiles, icons) — cache-first, cross-origin allowed.
  if (request.destination === 'image') {
    event.respondWith(imageCacheFirst(request))
    return
  }

  // Anything else cross-origin (e.g. Firestore) — don't intercept.
  if (new URL(request.url).origin !== self.location.origin) return

  // Our API routes (city search…) — always ask the server, never save.
  if (new URL(request.url).pathname.startsWith('/api/')) return

  // Next.js page requests (the RSC header) — don't intercept. A copy saved
  // here would come from the version deployed back then, and Next.js answers
  // a copy from another version by reloading the whole app.
  if (request.headers.has('RSC')) return

  // Navigations: network-first (stay fresh), fall back to cache when offline.
  // Saved by path alone: /history?open=… is the History page too.
  if (request.mode === 'navigate') {
    const path = new URL(request.url).pathname
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request)
          if (response.ok) {
            const cache = await caches.open(SHELL_CACHE)
            cache.put(path, response.clone())
          }
          return response
        } catch {
          const cache = await caches.open(SHELL_CACHE)
          return (
            (await cache.match(path)) ||
            (await cache.match('/')) ||
            Response.error()
          )
        }
      })()
    )
    return
  }

  // Same-origin static assets: stale-while-revalidate.
  event.respondWith(
    (async () => {
      const cache = await caches.open(SHELL_CACHE)
      // Ignoring ?dpl=… and the like: file names already change per build.
      const cached = await cache.match(request, { ignoreSearch: true })
      const fetching = fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            cache.put(request, response.clone())
          }
          return response
        })
        .catch(() => cached)
      return cached || fetching
    })()
  )
})

// Push notifications, sent by the API routes in src/app/api (see
// src/lib/server/push.ts for the message format).
self.addEventListener('push', (event) => {
  let message = {}
  try {
    message = event.data ? event.data.json() : {}
  } catch {
    message = { body: event.data?.text() }
  }
  event.waitUntil(
    self.registration.showNotification(message.title || 'Električky', {
      body: message.body,
      icon: '/icons/icon-192.png',
      // Android's status bar: a one-colour tram silhouette (Android paints it
      // white; a full-colour icon would show as a blank square).
      badge: '/icons/badge-96.png',
      tag: message.tag,
      data: { url: message.url || '/' },
      // Android only; iPhones always use the default sound and vibration.
      vibrate: [80, 60, 80, 60, 200],
    })
  )
})

// Tapping a notification opens the app (or brings it to the front) on the
// page the notification points to.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/', self.location.origin)
    .href
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })
      const open = windows.find((w) => 'focus' in w)
      if (open) {
        await open.focus()
        if (open.url !== url && 'navigate' in open)
          await open.navigate(url).catch(() => {})
        return
      }
      await self.clients.openWindow(url)
    })()
  )
})
