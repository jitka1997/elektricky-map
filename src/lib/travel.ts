export type TravelMode =
  'plane' | 'car' | 'bus' | 'train' | 'walk' | 'bike' | 'other' | 'ship'

export const TRAVEL_MODES: {
  value: TravelMode
  label: string
  icon: string
}[] = [
  { value: 'train', label: 'Train', icon: '🚆' },
  { value: 'bus', label: 'Bus', icon: '🚌' },
  { value: 'plane', label: 'Plane', icon: '✈️' },
  { value: 'ship', label: 'Ship', icon: '🚢' },
  { value: 'car', label: 'Car', icon: '🚗' },
  { value: 'bike', label: 'Bike', icon: '🚲' },
  { value: 'walk', label: 'Walk', icon: '🚶' },
  { value: 'other', label: 'Other', icon: '❓' },
]

export const DEFAULT_TRAVEL_MODE: TravelMode = 'other'

/** Emoji for a travel mode ("other" and older entries without one: a
 * question mark, since we don't know how). */
export const travelIcon = (mode?: TravelMode): string =>
  TRAVEL_MODES.find((m) => m.value === mode)?.icon ?? '❓'

/**
 * The picture that travels along a journey on the map instead of the emoji,
 * for the modes that have one: a trip by "other" (or by nothing, for older
 * entries) is played by our Električka, not by a question mark.
 */
export const journeyImage = (mode?: TravelMode): string | undefined =>
  (mode ?? 'other') === 'other' ? '/favicon-32x32.png' : undefined
