'use client'

import { useEffect, useSyncExternalStore } from 'react'

import {
  currentToasts,
  hideToast,
  noToasts,
  showToast,
  subscribeToToasts,
} from '@/lib/toast'

// A connection that drops for a moment (a tunnel, a lift) isn't worth a
// notice.
const OFFLINE_AFTER_MS = 2000

const subscribeToOnline = (listener: () => void) => {
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => {
    window.removeEventListener('online', listener)
    window.removeEventListener('offline', listener)
  }
}

/** Whether this device has a connection (true while the page is prepared). */
export const useOnline = () =>
  useSyncExternalStore(
    subscribeToOnline,
    () => navigator.onLine,
    () => true
  )

// The notices from lib/toast, stacked at the bottom of the screen, over
// everything else (pop-ups too, so a failed save inside one is seen). Tapping
// a notice closes it. Also says when the connection goes and comes back.
const Toasts = () => {
  const toasts = useSyncExternalStore(
    subscribeToToasts,
    currentToasts,
    noToasts
  )

  const online = useOnline()
  useEffect(() => {
    if (online) return
    let told = false
    const timer = setTimeout(() => {
      told = true
      // The strip at the top of the page says the rest (see PageWrapper).
      showToast("You're offline", { id: 'connection' })
    }, OFFLINE_AFTER_MS)
    // Runs when the connection is back.
    return () => {
      clearTimeout(timer)
      if (told) showToast('Back online', { id: 'connection' })
    }
  }, [online])

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-[3100] flex flex-col items-center gap-2 px-4"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          onClick={() => hideToast(toast.id)}
          className={`pointer-events-auto flex max-w-md cursor-pointer items-center gap-3 rounded-3xl px-4 py-2 text-sm font-medium shadow-lg motion-safe:animate-[toast-in_0.2s_ease-out] ${
            toast.kind === 'error'
              ? 'bg-error text-error-content'
              : 'bg-neutral text-neutral-content'
          }`}
        >
          <span>{toast.text}</span>
          {toast.action && (
            <button
              type="button"
              onClick={toast.action.run}
              className="btn btn-xs shrink-0 rounded-full"
            >
              {toast.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

export default Toasts
