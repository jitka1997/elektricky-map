// An entry's exact spot: where you were when you logged it, if you chose to
// show it. It's saved next to the city, which stays what Stats, Together and
// notifications use; only the map pin sits on the spot.
import { toDate } from '@/lib/dates'
import type { LocationEntry } from '@/lib/firebase'
import { samePlace } from '@/lib/places'
import { normalizeName } from '@/lib/utils'

/** Only a position at least this precise (in metres) can be shown as your
 * exact spot: phone GPS is usually within 5–20 m, while a computer locating
 * itself by Wi-Fi can be off by hundreds of metres or more. */
export const SPOT_ACCURACY_M = 100

export type Spot = { latitude: number; longitude: number }

/** A GPS reading, with how far off it may be (in metres). */
export type Here = Spot & { accuracy: number }

// 4 decimals is about 10 m: enough to find someone, and no more exact.
const round = (degrees: number) => Math.round(degrees * 1e4) / 1e4

/** The spot to save for a GPS reading, rounded to about 10 m. */
export const toSpot = ({ latitude, longitude }: Spot): Spot => ({
  latitude: round(latitude),
  longitude: round(longitude),
})

/** Where an entry's pin goes: its exact spot if shown, otherwise the city. */
export const pinOf = (entry: Spot & { spot?: Spot }): Spot =>
  entry.spot ?? { latitude: entry.latitude, longitude: entry.longitude }

// A spot can also have a name ("NFTS", "Home"): where in the city you are.
// It's saved as `spotName` next to the city, so everyday moves inside one
// city can be logged. A named spot always has an exact pin too (the forms
// ask for one), or everything in a city would sit on the same point of the
// map. Like the pin, the name is extra detail: Stats' cities, Together and
// notifications still go by the city.

/** The longest name a spot can have. */
export const SPOT_NAME_MAX = 40

/** A typed spot name as it's saved: single spaces, no loose ends. */
export const cleanSpotName = (name?: string | null) =>
  (name ?? '').replace(/\s+/g, ' ').trim().slice(0, SPOT_NAME_MAX)

/** Whether two spot names are the same spot (case and accents don't count;
 * two entries without a name match too). */
export const sameSpotName = (a?: string | null, b?: string | null) =>
  normalizeName(cleanSpotName(a)) === normalizeName(cleanSpotName(b))

/** A spot someone has named in a city. */
export type NamedSpot = {
  name: string
  // How many entries use it, and when the latest one is.
  uses: number
  lastUsed: number
  // Where it was last pinned on the map, if it ever was.
  pin?: Spot
}

/** The spots named in a city in these entries (one person's), most used
 * first. Name and pin come from the latest entry that has them. */
export const spotsIn = (
  locations: LocationEntry[],
  city: { city: string; country: string; placeId?: string | null }
): NamedSpot[] => {
  const spots = new Map<string, NamedSpot & { pinnedAt: number }>()
  for (const l of locations) {
    const name = cleanSpotName(l.spotName)
    if (!name || !samePlace(city, l)) continue
    const time = toDate(l.createdAt).getTime()
    const key = normalizeName(name)
    const item = spots.get(key) ?? { name, uses: 0, lastUsed: 0, pinnedAt: 0 }
    item.uses++
    if (time > item.lastUsed) {
      item.lastUsed = time
      item.name = name
    }
    if (l.spot && time > item.pinnedAt) {
      item.pinnedAt = time
      item.pin = l.spot
    }
    spots.set(key, item)
  }
  return [...spots.values()]
    .sort((a, b) => b.uses - a.uses || b.lastUsed - a.lastUsed)
    .map(({ name, uses, lastUsed, pin }) => ({ name, uses, lastUsed, pin }))
}

/** Where a named spot in a city was last pinned on the map (in one person's
 * entries), if it was. */
export const pinOfSpot = (
  locations: LocationEntry[],
  city: { city: string; country: string; placeId?: string | null },
  name: string
): Spot | undefined =>
  cleanSpotName(name)
    ? spotsIn(locations, city).find((s) => sameSpotName(s.name, name))?.pin
    : undefined
