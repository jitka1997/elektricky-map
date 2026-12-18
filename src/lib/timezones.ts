import tzLookup from '@photostructure/tz-lookup'

// What time it is where someone is: the time zone comes from the pin's
// coordinates (the lookup is built in, so it works offline), and is compared
// with this device's clock.

/** How many minutes a time zone is ahead of UTC at time `t` (ms). */
const offsetMinutes = (timeZone: string, t: number) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(t)
  const part = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value)
  const local = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute')
  )
  return Math.round((local - t) / 60_000)
}

/**
 * The clock at a place at time `t` (ms), e.g. "21:40", how many hours that is
 * ahead of this device (negative = behind), and whether that's another day
 * there. Null if it can't be told.
 */
export const localTimeAt = (latitude: number, longitude: number, t: number) => {
  try {
    const timeZone = tzLookup(latitude, longitude)
    const time = new Date(t).toLocaleTimeString([], {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
    })
    // Minutes are cut off above, which would shift the difference by one.
    const minute = Math.floor(t / 60_000) * 60_000
    const here = -new Date(minute).getTimezoneOffset()
    const ahead = offsetMinutes(timeZone, minute) - here
    // Whether it's already tomorrow there, or still yesterday (1, -1 or 0).
    const dayOf = (shift: number) => {
      const d = new Date(minute + shift * 60_000)
      return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
    }
    const day = Math.round((dayOf(ahead) - dayOf(0)) / 86_400_000)
    return { time, ahead: ahead / 60, day }
  } catch {
    return null
  }
}

/** e.g. "6 h ahead of you", "5.5 h behind you", "same time as you". */
export const aheadText = (hours: number) =>
  hours === 0
    ? 'same time as you'
    : `${Math.round(Math.abs(hours) * 100) / 100} h ${hours > 0 ? 'ahead of' : 'behind'} you`
