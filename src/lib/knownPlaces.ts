// Places the group has already logged. They can be picked without the search
// service, so they work offline: your own most-visited ones as quick picks
// under the search box, and all of them as what typing finds while offline.
import { toDate } from '@/lib/dates'
import { placeKeyFor } from '@/lib/places'
import { cleanSpotName } from '@/lib/spot'
import type { LocationData } from '@/lib/types'
import { type CityOption, normalizeName } from '@/lib/utils'

export type KnownPlace = {
  place: CityOption
  // How often you arrived there yourself (up to now), and when last.
  visits: number
  lastVisit: number
  // For one of your named spots in that place (see knownSpots): its name.
  spotName?: string
}

/** Every place anyone has logged, once each. */
export const knownPlaces = (
  locationData: LocationData[],
  myId: string | undefined,
  now: number
): KnownPlace[] => {
  const keyOf = placeKeyFor(locationData.flatMap((u) => u.locations ?? []))
  const places = new Map<string, KnownPlace & { firstLogged: number }>()
  for (const u of locationData) {
    const oldestFirst = (u.locations ?? [])
      .map((l) => ({ l, time: toDate(l.createdAt).getTime() }))
      .sort((a, b) => a.time - b.time)
    let previousKey: string | undefined
    for (const { l, time } of oldestFirst) {
      const key = keyOf(l)
      let item = places.get(key)
      // Name and position come from the first time it was logged (the same
      // choice resolvePlace makes when a place is picked).
      if (!item || time < item.firstLogged) {
        item = {
          visits: item?.visits ?? 0,
          lastVisit: item?.lastVisit ?? 0,
          firstLogged: time,
          place: {
            city: l.city.trim(),
            country: l.country.trim(),
            latitude: l.latitude,
            longitude: l.longitude,
            placeId: l.placeId,
            countryCode: l.countryCode,
          },
        }
        places.set(key, item)
      }
      // Logging the city you're already in isn't another visit.
      if (u.userId === myId && time <= now && key !== previousKey) {
        item.visits++
        item.lastVisit = Math.max(item.lastVisit, time)
      }
      previousKey = key
    }
  }
  return [...places.values()]
}

/**
 * Your own named spots (see spot.ts), each with the place it's in and how
 * often you went there. They can be favourites next to the cities.
 */
export const knownSpots = (
  locationData: LocationData[],
  myId: string | undefined,
  now: number
): KnownPlace[] => {
  const keyOf = placeKeyFor(locationData.flatMap((u) => u.locations ?? []))
  const mine = locationData.find((u) => u.userId === myId)?.locations ?? []
  const oldestFirst = mine
    .map((l) => ({ l, time: toDate(l.createdAt).getTime() }))
    .filter(({ time }) => time <= now)
    .sort((a, b) => a.time - b.time)
  const spots = new Map<string, KnownPlace>()
  let previousKey: string | undefined
  for (const { l, time } of oldestFirst) {
    const name = cleanSpotName(l.spotName)
    const key = `${keyOf(l)}|${normalizeName(name)}`
    if (name) {
      const item = spots.get(key) ?? {
        visits: 0,
        lastVisit: 0,
        spotName: name,
        place: {
          city: l.city.trim(),
          country: l.country.trim(),
          latitude: l.latitude,
          longitude: l.longitude,
          placeId: l.placeId,
          countryCode: l.countryCode,
        },
      }
      // Logging the spot you're already at isn't another visit.
      if (key !== previousKey) {
        item.visits++
        item.lastVisit = time
        // The latest spelling.
        item.spotName = name
      }
      spots.set(key, item)
    }
    previousKey = key
  }
  return [...spots.values()]
}

/** Your own places, most visited first (the latest visit breaks a tie). */
export const favoritePlaces = (known: KnownPlace[], count: number) =>
  known
    .filter((k) => k.visits > 0)
    .sort((a, b) => b.visits - a.visits || b.lastVisit - a.lastVisit)
    .slice(0, count)

/** Known places whose name contains what's typed; names that start with it
 * first, then your own most-visited ones. */
export const searchKnownPlaces = (
  known: KnownPlace[],
  query: string,
  limit: number
): CityOption[] => {
  const q = normalizeName(query)
  if (!q) return []
  const starts = (k: KnownPlace) =>
    normalizeName(k.place.city).startsWith(q) ? 1 : 0
  return known
    .filter((k) => normalizeName(k.place.city).includes(q))
    .sort((a, b) => starts(b) - starts(a) || b.visits - a.visits)
    .slice(0, limit)
    .map((k) => k.place)
}
