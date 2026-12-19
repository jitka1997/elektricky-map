'use client'

import { useState } from 'react'

import { listNames } from '@/lib/names'
import {
  DAY,
  distinctPlaceColors,
  formatDay,
  type Place,
  type StatsPerson,
  toPeople,
} from '@/lib/stats'
import type { LocationData } from '@/lib/types'

const HERE_NOW = 'var(--color-base-300)'

const shortDay = (t: number) =>
  new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/** Date marks along the timeline: days, weeks or months, by its length. */
const ticksBetween = (from: number, to: number) => {
  const days = (to - from) / DAY
  const ticks: { t: number; text: string }[] = []
  if (days <= 84) {
    const step = days <= 9 ? 2 : days <= 35 ? 7 : 14
    const d = new Date(from)
    d.setHours(0, 0, 0, 0)
    for (
      d.setDate(d.getDate() + step);
      d.getTime() < to;
      d.setDate(d.getDate() + step)
    )
      ticks.push({ t: d.getTime(), text: shortDay(d.getTime()) })
    return ticks
  }
  const step = days <= 200 ? 1 : days <= 600 ? 3 : 12
  const start = new Date(from)
  for (let m = start.getMonth() + 1; ; m++) {
    const date = new Date(start.getFullYear(), m, 1)
    if (date.getTime() >= to) break
    if (date.getMonth() % step) continue
    ticks.push({
      t: date.getTime(),
      text:
        date.toLocaleDateString('en-GB', { month: 'short' }) +
        (date.getMonth() === 0 ? ` ${date.getFullYear()}` : ''),
    })
  }
  return ticks
}

/** "Sat 21 Dec 2026". */
const weekDay = (t: number) =>
  `${new Date(t).toLocaleDateString('en-GB', { weekday: 'short' })} ${formatDay(t)}`

type Props = { locationData: LocationData[]; meId: string; now: number }

// Who will be where, from now until a while after the last plan: a ribbon
// per person, colored by city, so the same color in two rows means they are
// in the same place then. Sliding along it (a finger, the mouse or the arrow
// keys) picks a day, described in the card underneath.
const PlansTimeline = ({ locationData, meId, now }: Props) => {
  const [picked, setPicked] = useState<number | null>(null)

  // Past the last plan, since nobody logs when a stay ends.
  const all = toPeople(locationData, Infinity)
  const last = Math.max(
    ...all.flatMap((p) => p.entries.map((e) => e.time)).filter((t) => t > now)
  )
  if (!isFinite(last)) return null
  const to = last + Math.max(7 * DAY, (last - now) * 0.15)
  const span = to - now
  const pos = (t: number) => ((Math.max(t, now) - now) / span) * 100

  // The cities someone plans to go to.
  const planned = new Set(
    all.flatMap((p) =>
      p.entries.filter((e) => e.time > now).map((e) => e.place.key)
    )
  )
  const firstPlan = (p: StatsPerson) =>
    p.entries.find((e) => e.time > now)?.time ?? Infinity
  // Everyone who is in one of those cities at some point: the people with
  // plans, and those who are simply there already.
  const rows = toPeople(locationData, to)
    .map((p) => ({
      ...p,
      stays: p.stays
        .filter((s) => s.end > now)
        .map((s) => ({ ...s, start: Math.max(s.start, now) })),
    }))
    .filter((p) => p.stays.some((s) => planned.has(s.place.key)))
    .sort(
      (a, b) =>
        Number(b.id === meId) - Number(a.id === meId) ||
        firstPlan(a) - firstPlan(b)
    )
  const who = (p: StatsPerson) => (p.id === meId ? 'You' : p.name)

  const plannedPlaces = rows
    .flatMap((p) => p.stays)
    .filter((s) => planned.has(s.place.key))
    .sort((a, b) => a.start - b.start)
    .map((s) => s.place)
  const colors = distinctPlaceColors(plannedPlaces)
  const colorOf = (place: Place) => colors.get(place.key) ?? HERE_NOW
  const legend = [...new Map(plannedPlaces.map((p) => [p.key, p])).values()]
  const someStayPut = rows.some((p) =>
    p.stays.some((s) => !planned.has(s.place.key))
  )

  const ticks = ticksBetween(now, to).filter(
    // Clear of "Now" on the left and of the right edge.
    ({ t }) => pos(t) > 12 && pos(t) < 88
  )

  // The picked day, if it's inside what the timeline shows.
  const t = picked !== null && picked >= now && picked <= to ? picked : null
  const pickAt = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width))
    setPicked(now + x * span)
  }
  // On that day: each city, and who is in it.
  const groups: { place: Place; names: string[] }[] = []
  if (t !== null)
    for (const p of rows) {
      const stay = p.stays.find((s) => s.start <= t && t <= s.end)
      if (!stay) continue
      const group = groups.find((g) => g.place.key === stay.place.key)
      if (group) group.names.push(who(p))
      else groups.push({ place: stay.place, names: [who(p)] })
    }
  groups.sort((a, b) => b.names.length - a.names.length)
  const daysAway =
    t === null
      ? 0
      : Math.round(
          (new Date(t).setHours(0, 0, 0, 0) -
            new Date(now).setHours(0, 0, 0, 0)) /
            DAY
        )

  return (
    <section className="card bg-base-200 shadow-md">
      <div className="card-body gap-4">
        <div>
          <h2 className="card-title">Who&apos;s where</h2>
          <p className="text-sm opacity-70">
            From now until after the last plan. The same color means the same
            city.
          </p>
        </div>
        <div className="relative grid grid-cols-[3.25rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5">
          {rows.map((p) => (
            <div key={p.id} className="contents">
              <span className="truncate text-right text-xs font-bold">
                {who(p)}
              </span>
              {/* Fades out on the right: the last stay goes on. */}
              <div className="bg-base-100 relative h-7 overflow-hidden rounded-l-md mask-r-from-[calc(100%-1.25rem)]">
                {p.stays.map((s) => {
                  const isPlanned = planned.has(s.place.key)
                  return (
                    <span
                      key={s.start}
                      title={`${s.place.city}${s.start > now ? ` from ${shortDay(s.start)}` : ''}`}
                      className={`border-base-200 @container absolute inset-y-0 min-w-0.5 border-l-2 first:border-l-0 ${
                        isPlanned ? 'text-black/80' : 'text-base-content/70'
                      }`}
                      style={{
                        left: `${pos(s.start)}%`,
                        width: `${pos(s.end) - pos(s.start)}%`,
                        background: colorOf(s.place),
                      }}
                    >
                      {/* The name, where the ribbon is wide enough. */}
                      <span className="hidden truncate px-1.5 text-[0.6875rem] leading-7 font-semibold @min-[3rem]:block">
                        {s.place.city}
                      </span>
                    </span>
                  )
                })}
              </div>
            </div>
          ))}
          <span />
          <div className="relative h-5 text-[0.6875rem] opacity-70">
            <span className="border-base-300 absolute top-0 left-0 border-l pl-1 leading-5">
              Now
            </span>
            {ticks.map((tick) => (
              <span
                key={tick.t}
                className="border-base-300 absolute top-0 border-l pl-1 leading-5 whitespace-nowrap"
                style={{ left: `${pos(tick.t)}%` }}
              >
                {tick.text}
              </span>
            ))}
          </div>
          {/* Over the rows (past the names column): takes the sliding, and
              draws the picked day. Sliding sideways picks; up and down still
              scrolls the page. */}
          <div
            role="slider"
            tabIndex={0}
            aria-label="Day to look at"
            aria-valuemin={now}
            aria-valuemax={to}
            aria-valuenow={t ?? now}
            aria-valuetext={formatDay(t ?? now)}
            className="absolute inset-y-0 right-0 left-15 cursor-crosshair touch-pan-y"
            onPointerDown={pickAt}
            onPointerMove={pickAt}
            onKeyDown={(e) => {
              const step =
                e.key === 'ArrowLeft' ? -DAY : e.key === 'ArrowRight' ? DAY : 0
              if (!step) return
              e.preventDefault()
              setPicked(Math.min(to, Math.max(now, (t ?? now) + step)))
            }}
          >
            {t !== null && (
              <span
                className="bg-base-content absolute inset-y-0 w-0.5 -translate-x-1/2 rounded-full"
                style={{ left: `${pos(t)}%` }}
              />
            )}
          </div>
        </div>
        <div
          aria-live="polite"
          className="bg-base-100 rounded-field flex min-h-16 flex-col justify-center gap-1 px-4 py-3 text-sm"
        >
          {t === null ? (
            <span className="opacity-70">
              Slide along the timeline to see who is where on a day.
            </span>
          ) : (
            <>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-bold">{weekDay(t)}</span>
                <span className="opacity-70">
                  {daysAway <= 0
                    ? 'today'
                    : daysAway === 1
                      ? 'tomorrow'
                      : `in ${daysAway} days`}
                </span>
              </div>
              {groups.map(({ place, names }) => (
                <div key={place.key} className="flex items-baseline gap-2">
                  <span
                    className="h-3 w-3 shrink-0 translate-y-0.5 rounded-sm"
                    style={{ background: colorOf(place) }}
                  />
                  <span className="min-w-0">
                    <span className="font-semibold">{place.city}</span>
                    <span className="opacity-70">{' · '}</span>
                    {listNames(names)}
                    {names.length > 1 && ' 🎉'}
                  </span>
                </div>
              ))}
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {legend.map((place) => (
            <Swatch key={place.key} color={colorOf(place)}>
              {place.city}
            </Swatch>
          ))}
          {someStayPut && <Swatch color={HERE_NOW}>Where they are now</Swatch>}
        </div>
      </div>
    </section>
  )
}

const Swatch = ({
  color,
  children,
}: {
  color: string
  children: React.ReactNode
}) => (
  <span className="inline-flex items-center gap-1.5">
    <span className="h-3 w-3 rounded-sm" style={{ background: color }} />
    {children}
  </span>
)

export default PlansTimeline
