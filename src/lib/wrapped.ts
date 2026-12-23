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
  // Only for an admin: everyone, to look at each person's.
  people?: { key: string; name: string }[]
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

/** Whether the signed-in user has a Wrapped to open. Never throws. */
export const wrappedAvailable = async (): Promise<boolean> => {
  try {
    return (await get('?check=1')).available === true
  } catch {
    return false
  }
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
