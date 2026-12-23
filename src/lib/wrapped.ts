'use client'

import { auth } from '@/lib/firebase'
import { isOffline, OfflineError } from '@/lib/utils'

/** One person's Wrapped, as /api/wrapped sends it. */
export interface WrappedStory {
  year: string
  key: string
  name: string
  // Each slide's markup, made outside the app (see /api/wrapped).
  slides: string[]
  // Shapes the slides share (the maps' land), for an <svg><defs>.
  defs: string
  // The last slide as a picture to share: a data URL, or null if not made.
  card: string | null
  // Only for an admin: everyone, to look at each person's…
  people?: { key: string; name: string }[]
  // …and whether it is open to everyone, and when they were told.
  release?: { open: boolean; announcedAt: string | null }
}

const get = async (query: string) => {
  if (isOffline()) throw new OfflineError('Wrapped')
  const token = await auth.currentUser?.getIdToken()
  if (!token) throw new Error('Not signed in')
  let response: Response
  try {
    response = await fetch(`/api/wrapped${query}`, {
      headers: { authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
  } catch (error) {
    if (isOffline()) throw new OfflineError('Wrapped')
    if (error instanceof TypeError)
      throw new Error(
        "Couldn't reach the server. Check your internet and try again."
      )
    throw error
  }
  if (!response.ok) throw new Error(`Request failed (${response.status})`)
  return response.json()
}

// The server takes a few seconds to answer when it hasn't been asked for a
// while, so a "yes" is remembered on the device (per person) and the way in
// shows at once the next time.
const knownKey = () => {
  const uid = auth.currentUser?.uid
  return uid ? `wrapped-2026:${uid}` : null
}

/** What this device remembers from the last check, without asking. */
export const wrappedKnown = (): boolean => {
  try {
    const key = knownKey()
    return key !== null && localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

// One question to the server at a time, shared by everyone who asks.
let asking: Promise<boolean> | null = null
let askingFor: string | null = null

/**
 * Whether the signed-in user has a Wrapped to open. Never throws: when the
 * server can't be reached, it is what the device remembers.
 */
export const wrappedAvailable = (): Promise<boolean> => {
  const key = knownKey()
  // Someone else signed in on this device: their answer is their own.
  if (key !== askingFor) asking = null
  askingFor = key
  if (asking) return asking
  const ask = (async () => {
    try {
      const yes = (await get('?check=1')).available === true
      try {
        if (key && yes) localStorage.setItem(key, '1')
        else if (key) localStorage.removeItem(key)
      } catch {
        // No storage (private mode): it just asks again next time.
      }
      return yes
    } catch {
      return wrappedKnown()
    } finally {
      // A "no" may turn into a "yes" when Wrapped opens, so ask again later.
      setTimeout(() => {
        if (asking === ask) asking = null
      }, 30_000)
    }
  })()
  asking = ask
  return asking
}

/**
 * The signed-in user's Wrapped, or null if there is none (yet). `as` asks for
 * another person's, which the server only gives an admin.
 */
export const fetchWrapped = async (
  as?: string
): Promise<WrappedStory | null> => {
  const data = await get(as ? `?as=${encodeURIComponent(as)}` : '')
  return data.available ? (data as WrappedStory) : null
}

/**
 * Sends the "your Wrapped is ready" notification (an admin only): to the
 * admin's own devices as a test, or to everyone. Returns how many devices got
 * it. Throws with the server's reason when it refuses.
 */
export const announceWrapped = async (options: {
  test?: boolean
  again?: boolean
}): Promise<number> => {
  if (isOffline()) throw new OfflineError('Sending')
  const token = await auth.currentUser?.getIdToken()
  if (!token) throw new Error('Not signed in')
  const response = await fetch('/api/wrapped/announce', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(options),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok)
    throw new Error(data.error ?? `Request failed (${response.status})`)
  return data.sent ?? 0
}
