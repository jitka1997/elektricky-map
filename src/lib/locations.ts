import { formatDate, toDate } from '@/lib/dates'
import type { LocationEntry } from '@/lib/firebase'
import { samePlace } from '@/lib/places'
import type { CityOption } from '@/lib/utils'

/** Whether a picked city is the same place as a logged location (by place
 * ID, or by name for older entries; see places.ts). */
export const sameCity = (city: CityOption | null, loc?: LocationEntry) =>
  samePlace(city, loc)

/**
 * The entries immediately newer and older than time `t` (ms) in a newest-first
 * list — i.e. the neighbours an entry at that time would sit between.
 * `excludeId` skips the entry being edited.
 */
export const neighborsAt = (
  locations: LocationEntry[],
  t: number,
  excludeId?: string
) => {
  let newer: LocationEntry | undefined
  let older: LocationEntry | undefined
  for (const loc of locations) {
    if (excludeId && loc.id === excludeId) continue
    if (toDate(loc.createdAt).getTime() > t) newer = loc
    else {
      older = loc
      break
    }
  }
  return { newer, older }
}

/**
 * Whether a picked city repeats the entry right before or after time `t`
 * (logging it is allowed, after a warning). Then: since when you've been there
 * (the start of that stay), or for a repeat of the entry after, that entry's
 * time. `excludeId` skips the entry being edited.
 */
export const repeatAt = (
  locations: LocationEntry[],
  city: CityOption | null,
  t: number,
  excludeId?: string
) => {
  if (!city || isNaN(t)) return null
  const list = excludeId
    ? locations.filter((loc) => loc.id !== excludeId)
    : locations
  const { newer, older } = neighborsAt(list, t)
  if (older && sameCity(city, older)) {
    let i = list.indexOf(older)
    while (i + 1 < list.length && sameCity(city, list[i + 1])) i++
    return { next: false, since: toDate(list[i].createdAt) }
  }
  if (newer && sameCity(city, newer))
    return { next: true, since: toDate(newer.createdAt) }
  return null
}

/** The warning for a repeat found by repeatAt. */
export const repeatNote = (
  city: string,
  repeat: NonNullable<ReturnType<typeof repeatAt>>
) =>
  repeat.next
    ? `Your next entry, on ${formatDate(repeat.since)}, is ${city} too.`
    : `You've been in ${city} since ${formatDate(repeat.since)}.`

/** True if the location is logged for a time later than `now`. */
export const isFuture = (loc: LocationEntry, now: number) =>
  toDate(loc.createdAt).getTime() > now

/** Locations up to `now` (future/planned entries removed), order preserved. */
export const pastLocations = (locations: LocationEntry[], now: number) =>
  locations.filter((loc) => !isFuture(loc, now))
