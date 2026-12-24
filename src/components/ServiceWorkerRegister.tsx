'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

import { hideToast, showToast } from '@/lib/toast'

// What the worker tells open pages (see report in public/sw.js).
type WorkerMessage = {
  // A notification was tapped: the page to switch to (see askToGo there).
  go?: string
  // A download under way.
  label?: string
  done?: number
  total?: number
  // The version that is live, once everything of it is saved; and whether
  // this run saved the app for the first time or a new version of it.
  version?: string
  saved?: 'first' | 'update'
}

// Set by the first tap, key or scroll by hand, after which the page never
// reloads by itself.
const TOUCHES = ['pointerdown', 'keydown', 'wheel'] as const

const RELOADED_FOR = 'reloadedForVersion'

// Asks the worker to check for a new version and save it (see warm in sw.js).
const askToWarm = async () => {
  if (!navigator.onLine) return
  const registration = await navigator.serviceWorker.ready
  registration.active?.postMessage('warm')
}

// Registers the PWA service worker (public/sw.js) in production only. In
// development the cache would serve stale JS (code changes only showing up on a
// second reload), so there we remove any previously registered worker and its
// caches instead.
//
// Also shows what the worker is doing: how far saving the app for offline use
// is, and when a newer version than the one on screen is out. An untouched
// page then shows it by itself; one in use asks in a pop-up, and "Later"
// leaves a small notice with the button at the bottom.
const ServiceWorkerRegister = () => {
  // A newer version is saved and waiting; and whether "Later" was picked.
  const [ready, setReady] = useState(false)
  const [later, setLater] = useState(false)
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return

    if (process.env.NODE_ENV !== 'production') {
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => registrations.forEach((r) => r.unregister()))
      caches?.keys().then((keys) => keys.forEach((key) => caches.delete(key)))
      return
    }

    navigator.serviceWorker
      .register('/sw.js')
      .catch((error) =>
        console.error('Service worker registration failed:', error)
      )

    let touched = false
    const touch = () => {
      touched = true
    }
    const onMessage = ({
      data,
      ports,
    }: MessageEvent<WorkerMessage | undefined>) => {
      if (!data || typeof data !== 'object') return
      if (data.go) {
        // Switch pages inside the running app, and tell the worker it's done
        // so it doesn't load the page anew.
        const to = new URL(data.go, location.href)
        if (to.origin === location.origin)
          router.push(to.pathname + to.search + to.hash)
        ports[0]?.postMessage('going')
        return
      }
      if (!data.version) {
        const { label = '', done = 0, total = 0 } = data
        if (done < total)
          showToast(`${label} ${Math.round((done / total) * 100)}%`, {
            id: 'saving',
            // In case the download stops halfway (the connection went).
            ms: 20_000,
          })
        else hideToast('saving')
        return
      }
      if (data.saved === 'first')
        showToast('Električky now works without internet too', {
          id: 'saving',
        })
      else hideToast('saving')
      if (data.version === process.env.NEXT_PUBLIC_VERSION) return
      // Once per version, so a page that somehow stays old can't keep
      // reloading.
      let reloaded = true
      try {
        reloaded = sessionStorage.getItem(RELOADED_FOR) === data.version
        if (!touched && !reloaded)
          sessionStorage.setItem(RELOADED_FOR, data.version)
      } catch {
        // Private mode etc.: offer the button instead.
      }
      if (!touched && !reloaded) return location.reload()
      setReady(true)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') askToWarm()
    }
    for (const type of TOUCHES)
      addEventListener(type, touch, { once: true, passive: true })
    navigator.serviceWorker.addEventListener('message', onMessage)
    document.addEventListener('visibilitychange', onVisible)

    // Once the app has settled, have the worker save fresh copies of every
    // page, so they open offline later.
    const timer = setTimeout(askToWarm, 5000)
    return () => {
      clearTimeout(timer)
      for (const type of TOUCHES) removeEventListener(type, touch)
      navigator.serviceWorker.removeEventListener('message', onMessage)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [router])

  const putOff = () => {
    setLater(true)
    showToast('A new version of Električky is ready', {
      id: 'new-version',
      ms: null,
      action: { label: 'Show it', run: () => location.reload() },
    })
  }
  // Not over a Wrapped story that is playing: it waits until that is closed.
  const open = ready && !later && pathname !== '/wrapped'

  return (
    // Above the map and the other pop-ups, under the notices.
    <div
      className={`modal z-[3000] ${open ? 'modal-open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-version-title"
    >
      <div className="modal-box">
        <h3 id="new-version-title" className="text-lg font-bold">
          A new version of Električky is ready
        </h3>
        <p className="py-4">
          Show it now to get the latest changes. It only takes a moment.
        </p>
        <div className="modal-action">
          <button type="button" className="btn btn-ghost" onClick={putOff}>
            Later
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => location.reload()}
          >
            Show it
          </button>
        </div>
      </div>
      <button
        type="button"
        className="modal-backdrop"
        aria-label="Later"
        onClick={putOff}
      />
    </div>
  )
}

export default ServiceWorkerRegister
