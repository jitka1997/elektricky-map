// Short notices at the bottom of the screen: what just happened after a tap
// ("Prague logged"), or what the app is doing by itself (saving for offline
// use, a new version). Shown by Toasts; callable from anywhere.

export type Toast = {
  id: string
  text: string
  kind: 'info' | 'error'
  // A button inside the notice (e.g. "Show it" for a new version).
  action?: { label: string; run: () => void }
}

type Options = {
  // A notice with the same id replaces the one on screen (e.g. progress).
  id?: string
  kind?: Toast['kind']
  action?: Toast['action']
  // How long it stays; null keeps it until tapped or hidden.
  ms?: number | null
}

const DEFAULT_MS = 4000

let toasts: Toast[] = []
let count = 0
const listeners = new Set<() => void>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()

const set = (next: Toast[]) => {
  toasts = next
  listeners.forEach((listener) => listener())
}

export const hideToast = (id: string) => {
  clearTimeout(timers.get(id))
  timers.delete(id)
  if (toasts.some((t) => t.id === id)) set(toasts.filter((t) => t.id !== id))
}

export const showToast = (text: string, options: Options = {}) => {
  const id = options.id ?? `toast-${++count}`
  const toast: Toast = {
    id,
    text,
    kind: options.kind ?? 'info',
    action: options.action,
  }
  set(
    toasts.some((t) => t.id === id)
      ? toasts.map((t) => (t.id === id ? toast : t))
      : [...toasts, toast]
  )
  clearTimeout(timers.get(id))
  timers.delete(id)
  // Errors take longer to read, and matter more.
  const ms =
    options.ms === undefined
      ? toast.kind === 'error'
        ? DEFAULT_MS * 2
        : DEFAULT_MS
      : options.ms
  if (ms !== null)
    timers.set(
      id,
      setTimeout(() => hideToast(id), ms)
    )
  return id
}

// For useSyncExternalStore.
export const subscribeToToasts = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export const currentToasts = () => toasts
const NONE: Toast[] = []
export const noToasts = () => NONE
