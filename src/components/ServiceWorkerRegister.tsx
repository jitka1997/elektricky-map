'use client'

import { useEffect } from 'react'

// Registers the PWA service worker (public/sw.js) in production only. In
// development the cache would serve stale JS (code changes only showing up on a
// second reload), so there we remove any previously registered worker and its
// caches instead.
const ServiceWorkerRegister = () => {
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

    // Once the app has settled, have the worker save fresh copies of every
    // page (see warm in sw.js), so they open offline later.
    const timer = setTimeout(async () => {
      if (!navigator.onLine) return
      const registration = await navigator.serviceWorker.ready
      registration.active?.postMessage('warm')
    }, 5000)
    return () => clearTimeout(timer)
  }, [])

  return null
}

export default ServiceWorkerRegister
