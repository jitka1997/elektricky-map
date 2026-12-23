'use client'

import { allSaved, auth } from '@/lib/firebase'
import { isOffline, OfflineError } from '@/lib/utils'

// Calls one of our API routes as the signed-in user.
const callApi = async (path: string, method: string, body: unknown) => {
  if (isOffline()) throw new OfflineError()
  const token = await auth.currentUser?.getIdToken()
  if (!token) throw new Error('Not signed in')
  let response: Response
  try {
    response = await fetch(path, {
      method,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    })
  } catch (error) {
    // No connection: the browser's own "Failed to fetch" means nothing to
    // people.
    if (isOffline()) throw new OfflineError()
    if (error instanceof TypeError)
      throw new Error(
        "Couldn't reach the server. Check your internet and try again."
      )
    throw error
  }
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({ error: null }))
    throw new Error(
      error ??
        (response.status >= 500
          ? `Server error (${response.status}). The Vercel logs say why.`
          : `Request failed (${response.status})`)
    )
  }
  return response.json()
}

// Where this device is, so reminders arrive in its evening.
const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

export type PushStatus =
  | 'unsupported' // this browser can't do push
  | 'needs-install' // iPhone/iPad: only works from the home-screen app
  | 'dev' // the service worker only runs in the production build
  | 'denied' // the user blocked notifications
  | 'off'
  | 'on'

const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  // iPadOS reports itself as a Mac with a touch screen.
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true

const currentSubscription = async () => {
  const registration = await navigator.serviceWorker.getRegistration()
  return (await registration?.pushManager.getSubscription()) ?? null
}

/** Whether notifications are on for this device, or why they can't be. */
export const getPushStatus = async (): Promise<PushStatus> => {
  if (isIos() && !isInstalled()) return 'needs-install'
  if (
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  )
    return 'unsupported'
  if (process.env.NODE_ENV !== 'production') return 'dev'
  if (Notification.permission === 'denied') return 'denied'
  return (await currentSubscription()) ? 'on' : 'off'
}

// The VAPID public key as the bytes the push service expects.
const applicationServerKey = () => {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  if (!key) throw new Error('NEXT_PUBLIC_VAPID_PUBLIC_KEY is not set')
  const base64 = (key + '='.repeat((4 - (key.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/')
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
}

// Remembers (on this device) that the user turned notifications off on
// purpose, so the app doesn't keep inviting them back.
const TURNED_OFF_KEY = 'notificationsTurnedOff'
const setTurnedOff = (off: boolean) => {
  try {
    if (off) localStorage.setItem(TURNED_OFF_KEY, 'true')
    else localStorage.removeItem(TURNED_OFF_KEY)
  } catch {
    // Private mode etc.: not remembered.
  }
}
export const turnedOffOnPurpose = () => {
  try {
    return localStorage.getItem(TURNED_OFF_KEY) === 'true'
  } catch {
    return false
  }
}

/** Asks for permission and registers this device. Returns the new status. */
export const enablePush = async (): Promise<PushStatus> => {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted')
    return permission === 'denied' ? 'denied' : 'off'
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: applicationServerKey(),
  })
  try {
    await callApi('/api/push/devices', 'POST', {
      subscription: subscription.toJSON(),
      timeZone: deviceTimeZone(),
    })
  } catch (error) {
    // Not saved on the server, so undo it here too: otherwise this device
    // would look "on" without ever getting anything.
    await subscription.unsubscribe().catch(() => {})
    throw error
  }
  setTurnedOff(false)
  return 'on'
}

/**
 * If this device is subscribed, saves the subscription on the server again.
 * Fixes a phone that thinks it's on while the server never saved it (or
 * removed it), and picks up a subscription the browser renewed by itself.
 */
export const resyncPush = async () => {
  const subscription = await currentSubscription()
  if (!subscription) return
  await callApi('/api/push/devices', 'POST', {
    subscription: subscription.toJSON(),
    timeZone: deviceTimeZone(),
  })
}

/** Stops notifications on this device. */
export const disablePush = async () => {
  setTurnedOff(true)
  const subscription = await currentSubscription()
  if (!subscription) return
  await callApi('/api/push/devices', 'DELETE', {
    endpoint: subscription.endpoint,
  }).catch(() => {})
  await subscription.unsubscribe()
}

/** Sends a test notification to all of your devices; returns how many. */
export const sendTestPush = async (): Promise<number> =>
  (await callApi('/api/push/test', 'POST', {})).sent

// Entries whose arrival notification hasn't gone out yet (made offline, and
// maybe the app was closed before it got back online).
const PENDING_KEY = 'elektricky-pending-arrivals'
const pendingArrivals = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) ?? '[]')
  } catch {
    return []
  }
}
const setPendingArrivals = (ids: string[]) =>
  localStorage.setItem(PENDING_KEY, JSON.stringify(ids))

const sendArrival = async (locationId: string) => {
  // The server reads the entry, so it has to be there first: made offline,
  // that's once the device is back online.
  await allSaved()
  // Signed out meanwhile: keep it until someone's signed in again.
  if (!auth.currentUser) return
  try {
    await callApi('/api/notify/arrival', 'POST', {
      locationId,
      timeZone: deviceTimeZone(),
    })
  } catch (error) {
    // Offline again: keep it for next time. Anything else (e.g. the entry
    // was deleted meanwhile) won't get better by retrying.
    if (error instanceof OfflineError) return
    console.error('Arrival notification failed:', error)
  }
  setPendingArrivals(pendingArrivals().filter((id) => id !== locationId))
}

/**
 * Lets friends in that city know about a new entry ("Ani just arrived in
 * Brno" / "Ani is coming to Brno"). Fire and forget: the entry is saved
 * either way. Made offline, it goes out once the entry has reached the
 * server (the server skips entries more than 3 hours old by then).
 */
export const notifyNewEntry = (locationId: string) => {
  setPendingArrivals([...new Set([...pendingArrivals(), locationId])])
  void sendArrival(locationId)
}

/** Sends notifications left over from entries made offline (app open). */
export const sendPendingArrivals = () => {
  if (isOffline()) return
  for (const id of pendingArrivals()) void sendArrival(id)
}

// Not on every glance at the app: once in a while is plenty.
const DUE_EVERY = 5 * 60 * 1000
let lastDueCheck = 0

/**
 * Has the server send the arrival notifications of planned entries whose
 * time has come (anyone's, not just yours): the hourly job that also does it
 * often skips hours. Called when the app opens or comes back to the front.
 * Fire and forget.
 */
export const sendDueArrivals = () => {
  if (isOffline() || !auth.currentUser) return
  if (Date.now() - lastDueCheck < DUE_EVERY) return
  lastDueCheck = Date.now()
  callApi('/api/notify/due', 'POST', {}).catch((error) => {
    // Try again next time rather than in 5 minutes.
    lastDueCheck = 0
    if (!(error instanceof OfflineError))
      console.error('Checking for arrivals failed:', error)
  })
}

/** The "Remind me to check in" setting (days; 0 = off). */
export const saveReminderDays = (reminderDays: number) =>
  callApi('/api/reminders', 'POST', { reminderDays })

/** "Yes, still here": restarts the reminder clock. */
export const checkIn = () => callApi('/api/reminders/checkin', 'POST', {})
