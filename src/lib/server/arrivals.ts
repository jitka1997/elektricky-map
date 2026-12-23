// Arrival notifications (server only): "Ani just rolled into Brno", sent to
// everyone whose latest location is that city. An entry logged for about now
// sends it right away (/api/notify/arrival); a planned one sends it when its
// time has come (sendDueArrivals).
import {
  type DocumentData,
  FieldValue,
  type QueryDocumentSnapshot,
  Timestamp,
} from 'firebase-admin/firestore'

import { shortName } from '@/lib/names'
import { samePlace } from '@/lib/places'
import { adminDb } from '@/lib/server/admin'
import { type PushMessage, sendToUsers } from '@/lib/server/push'

const HOUR = 60 * 60 * 1000

/** An entry for later than this from now is a plan, not an arrival. */
export const PLANNED_AHEAD = 10 * 60 * 1000

// How long after a plan's time its arrival is still worth telling. Wide,
// because nothing checks on the minute: the hourly job often skips hours,
// and otherwise it waits for someone to open the app.
const DUE_WINDOW = 12 * HOUR

/** The same place, by ID (or by name for entries from before IDs). */
export const sameAs = (a: DocumentData, b: DocumentData) =>
  samePlace(
    { city: String(a.city), country: String(a.country), placeId: a.placeId },
    { city: String(b.city), country: String(b.country), placeId: b.placeId }
  )

/** The name notifications call someone, from their user document. */
export const nameOf = (user: DocumentData | undefined) =>
  shortName(user?.displayName ?? null, user?.customName) || 'An Električka'

/** What the people already in the city get. */
export const arrivedMessage = (
  userId: string,
  name: string,
  city: string
): PushMessage => ({
  title: `Crrrrn! ${name} just rolled into ${city}`,
  body: 'Two Električky on the same tracks. Time to meet up?',
  url: '/',
  tag: `arrival-${userId}`,
})

export const ARRIVED_TTL = 12 * 60 * 60

/**
 * Sends the arrival notification for every planned entry whose time has come:
 * someone's current location, reached within the last 12 hours, that was
 * written down ahead of time (so nobody was told on the day; the "on the way"
 * notice went out back when it was planned, to whoever was there then).
 * Not for a repeat of the city they were in. Each entry notifies once, however
 * often this runs. Returns how many entries were announced (to anyone with a
 * device).
 */
export const sendDueArrivals = async () => {
  const db = adminDb()
  const now = Date.now()
  const nowTs = Timestamp.fromMillis(now)

  // Where everyone is now, and where they were before that.
  const users = await db.collection('users').get()
  const people = await Promise.all(
    users.docs.map(async (user) => {
      const latest = await user.ref
        .collection('locations')
        .where('createdAt', '<=', nowTs)
        .orderBy('createdAt', 'desc')
        .limit(2)
        .get()
      return {
        user,
        current: latest.docs[0] as QueryDocumentSnapshot | undefined,
        previous: latest.docs[1] as QueryDocumentSnapshot | undefined,
      }
    })
  )

  let announced = 0
  for (const { user, current, previous } of people) {
    if (!current) continue
    const loc = current.data()
    const time = (loc.createdAt as Timestamp).toMillis()
    if (time < now - DUE_WINDOW) continue
    // Written down at about its own time or later: not a plan, and whoever
    // was to be told has been (or it was logged for the past: nobody is).
    if (current.createTime.toMillis() > time - PLANNED_AHEAD) continue
    if (previous && sameAs(previous.data(), loc)) continue

    const markers = db.collection('notifiedEntries')
    // Logged as an arrival and moved to a later time afterwards: already told.
    const first = await markers.doc(`${user.id}_${current.id}`).get()
    if (first.get('kind') === 'arrived') continue
    try {
      await markers
        .doc(`${user.id}_${current.id}_arrived`)
        .create({ at: FieldValue.serverTimestamp() })
    } catch {
      continue
    }

    const recipients = people
      .filter(
        (other) =>
          other.user.id !== user.id &&
          other.current &&
          sameAs(other.current.data(), loc)
      )
      .map((other) => other.user.id)
    if (!recipients.length) continue

    const sent = await sendToUsers(
      recipients,
      arrivedMessage(user.id, nameOf(user.data()), String(loc.city).trim()),
      ARRIVED_TTL
    )
    if (sent) announced++
  }
  return announced
}
