import { useState } from 'react'

import { Empty } from '@/components/stats/MeStats'
import PlaceBars from '@/components/stats/PlaceBars'
import UserIcon from '@/components/UserIcon'
import {
  calendarDays,
  DAY,
  daysAgo,
  formatDay,
  formatDays,
  formatRange,
  homeOf,
  type Overlap,
  placeColor,
  plural,
  type StatsPerson,
  type Stay,
  type Together,
  together,
} from '@/lib/stats'

type Props = {
  people: StatsPerson[]
  viewerId: string
  meId: string
  from: number
  now: number
  periodText: string
  // The friend picked in the ranking (null = the default pick).
  withId: string | null
  onWithChange: (id: string) => void
}

const TogetherStats = ({
  people,
  viewerId,
  meId,
  from,
  now,
  periodText,
  withId,
  onWithChange,
}: Props) => {
  const viewer = people.find((p) => p.id === viewerId)!
  const who = (p: StatsPerson) => (p.id === meId ? 'You' : p.name)

  const ranking = people
    .filter((p) => p.id !== viewerId)
    .map((p) => ({ person: p, tg: together(viewer.stays, p.stays, from, now) }))
    .sort((a, b) => b.tg.total - a.tg.total)

  if (!ranking.length)
    return <Empty>No one else has logged anything yet.</Empty>

  const max = ranking[0].tg.total || 1
  // Your own pair first when looking at someone else's stats.
  const defaultId =
    viewerId !== meId && ranking.some((r) => r.person.id === meId)
      ? meId
      : ranking[0].person.id
  const selected =
    ranking.find((r) => r.person.id === withId) ??
    ranking.find((r) => r.person.id === defaultId)!
  // The signed-in user goes first, so the pair reads from their side.
  const [a, b] =
    selected.person.id === meId
      ? [selected.person, viewer]
      : [viewer, selected.person]
  const pairTitle = `${who(a)} & ${b.id === meId ? 'you' : b.name}`

  return (
    <div className="flex flex-col gap-6">
      <section className="card bg-base-200 shadow-md">
        <div className="card-body gap-4">
          <div>
            <h2 className="card-title">
              {viewerId === meId
                ? 'Who you spend the most time with'
                : `Who ${viewer.name} spends the most time with`}
            </h2>
            <p className="text-sm opacity-70">
              Time in the same city, {periodText}. Pick someone to see more.
            </p>
          </div>
          <div className="flex flex-col gap-1">
            {ranking.map(({ person, tg }, i) => (
              <button
                key={person.id}
                type="button"
                aria-pressed={person.id === selected.person.id}
                onClick={() => onWithChange(person.id)}
                className={`rounded-field grid grid-cols-[1.25rem_2rem_minmax(0,1fr)_5.5rem] items-center gap-3 border px-3 py-2 text-left ${
                  person.id === selected.person.id
                    ? 'border-base-300 bg-base-100'
                    : 'hover:bg-base-300/50 border-transparent'
                }`}
              >
                <span className="text-center text-sm font-bold tabular-nums opacity-60">
                  {i + 1}
                </span>
                <UserIcon photoURL={person.photoURL} />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="flex items-center gap-2 truncate font-semibold">
                    {who(person)}
                    {person.id === meId && (
                      <span className="badge badge-neutral badge-xs">you</span>
                    )}
                  </span>
                  <span className="bg-base-300 h-2.5 overflow-hidden rounded-full">
                    <span
                      className="bg-base-content block h-full rounded-full"
                      style={{
                        width: `${tg.total ? Math.max(2, (tg.total / max) * 100) : 0}%`,
                      }}
                    />
                  </span>
                </span>
                <span className="text-right text-sm font-semibold tabular-nums">
                  {tg.total ? formatDays(tg.total) : '—'}
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card bg-base-200 shadow-md">
        <div className="card-body gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="flex -space-x-2">
                <UserIcon photoURL={a.photoURL} />
                <UserIcon photoURL={b.photoURL} />
              </div>
              <h2 className="card-title">{pairTitle}</h2>
            </div>
            <span className="badge">
              {formatDays(selected.tg.total)} together
            </span>
          </div>
          {selected.tg.overlaps.length ? (
            <PairDetails
              // A new pair starts with no day picked.
              key={`${a.id} ${b.id}`}
              tg={selected.tg}
              a={a}
              b={b}
              who={who}
              from={from}
              now={now}
            />
          ) : (
            <Empty>No time in the same city {periodText}.</Empty>
          )}
        </div>
      </section>
    </div>
  )
}

const PairDetails = ({
  tg,
  a,
  b,
  who,
  from,
  now,
}: {
  tg: Together
  a: StatsPerson
  b: StatsPerson
  who: (p: StatsPerson) => string
  from: number
  now: number
}) => {
  const last = tg.last!
  const longest = tg.longest!
  const isNow = last.end >= now - 60_000
  const lastText = daysAgo(last.end, now)
  // The moment picked on the timeline (by sliding along it, or from the list
  // below it), and whether the list shows every time together.
  const [picked, setPicked] = useState<number | null>(null)
  const [showAll, setShowAll] = useState(false)
  const pickedOverlap =
    picked === null ? undefined : covering(tg.overlaps, picked)
  const newestFirst = [...tg.overlaps].reverse()
  const LIST_SHORT = 5

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Moment
          label="Last together"
          value={
            isNow ? 'Right now' : lastText[0].toUpperCase() + lastText.slice(1)
          }
          detail={
            isNow
              ? `Both in ${last.place.city}`
              : `${last.place.city} · ${formatRange(last.start, last.end)}`
          }
        />
        <Moment
          label="Longest stretch"
          value={formatDays(tg.longestDays)}
          detail={`${longest.place.city} · ${formatRange(longest.start, longest.end)}`}
        />
        <Moment
          label="Times together"
          value={String(tg.overlaps.length)}
          detail={`in ${plural(tg.byPlace.length, 'city')}`}
        />
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold tracking-wide uppercase opacity-70">
          Side by side
        </p>
        <Timeline
          tg={tg}
          a={a}
          b={b}
          who={who}
          from={from}
          now={now}
          picked={picked}
          onPick={setPicked}
        />
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold tracking-wide uppercase opacity-70">
          Each time together
        </p>
        <div className="flex flex-col gap-1">
          {(showAll ? newestFirst : newestFirst.slice(0, LIST_SHORT)).map(
            (o) => (
              <button
                key={o.start}
                type="button"
                aria-pressed={o === pickedOverlap}
                // Shows it on the timeline above.
                onClick={() => setPicked((o.start + o.end) / 2)}
                className={`rounded-field grid grid-cols-[0.75rem_minmax(0,1fr)_auto] items-center gap-x-3 border px-3 py-2 text-left text-sm ${
                  o === pickedOverlap
                    ? 'border-base-300 bg-base-100'
                    : 'hover:bg-base-300/50 border-transparent'
                }`}
              >
                <span
                  className="h-3 w-3 rounded-sm"
                  style={{ background: placeColor(o.place) }}
                />
                <span className="flex min-w-0 flex-wrap gap-x-2">
                  <span className="font-semibold">{o.place.city}</span>
                  <span className="opacity-70">
                    {formatRange(o.start, o.end)}
                  </span>
                </span>
                <span className="font-semibold tabular-nums">
                  {formatDays(calendarDays([o]))}
                </span>
              </button>
            )
          )}
        </div>
        {newestFirst.length > LIST_SHORT && (
          <button
            type="button"
            className="link w-fit text-sm"
            onClick={() => setShowAll(!showAll)}
          >
            {showAll ? 'Show fewer' : `Show all ${newestFirst.length}`}
          </button>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold tracking-wide uppercase opacity-70">
          Cities together
        </p>
        <PlaceBars items={tg.byPlace.slice(0, 6)} format={formatDays} />
      </div>
    </>
  )
}

const Moment = ({
  label,
  value,
  detail,
}: {
  label: string
  value: string
  detail: string
}) => (
  <div className="bg-base-100 rounded-field flex flex-col gap-0.5 px-4 py-3">
    <span className="text-xs font-semibold tracking-wide uppercase opacity-70">
      {label}
    </span>
    <span className="text-xl font-bold tabular-nums">{value}</span>
    <span className="text-xs opacity-80">{detail}</span>
  </div>
)

// The stay or time together that covers moment `t`.
const covering = <T extends Stay | Overlap>(periods: T[], t: number) =>
  periods.find((p) => p.start <= t && t <= p.end)

// Both people's stays as colored ribbons over the period, with the time they
// were in the same city highlighted between them. Sliding along it (a finger,
// the mouse or the arrow keys) picks a day, described in the card underneath.
const Timeline = ({
  tg,
  a,
  b,
  who,
  from: periodFrom,
  now,
  picked,
  onPick,
}: {
  tg: Together
  a: StatsPerson
  b: StatsPerson
  who: (p: StatsPerson) => string
  from: number
  now: number
  picked: number | null
  onPick: (t: number) => void
}) => {
  // Start when the first of the two began logging, if that's later.
  const firstLog = Math.min(
    a.entries[0]?.time ?? now,
    b.entries[0]?.time ?? now
  )
  const from = Math.max(periodFrom, firstLog)
  const span = Math.max(now - from, 1)
  const pos = (t: number) => ((Math.max(t, from) - from) / span) * 100

  const homeKey = (p: StatsPerson) => homeOf(p.stays, periodFrom, now)?.key
  const colorOf = (p: StatsPerson, s: Stay) =>
    s.place.key === homeKey(p) ? 'var(--color-base-300)' : placeColor(s.place)

  const row = (p: StatsPerson) =>
    p.stays
      .filter((s) => s.end > from)
      .map((s) => (
        <span
          key={s.start}
          className="absolute inset-y-0 min-w-0.5"
          style={{
            left: `${pos(s.start)}%`,
            width: `${pos(s.end) - pos(s.start)}%`,
            background: colorOf(p, s),
          }}
        />
      ))

  // The picked day, if it's inside what the timeline shows.
  const t = picked !== null && picked >= from && picked <= now ? picked : null
  const overlap = t === null ? undefined : covering(tg.overlaps, t)
  const pickAt = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width))
    onPick(from + x * span)
  }

  // Month ticks; only quarters when the range is long.
  const months = (now - from) / (30 * 86_400_000)
  const ticks: { t: number; text: string; minor: boolean }[] = []
  const d = new Date(from)
  for (
    let y = d.getFullYear(), m = d.getMonth() + 1;
    new Date(y, m, 1).getTime() < now;
    m++
  ) {
    const date = new Date(y, m, 1)
    const month = date.getMonth()
    const quarter = month % 3 === 0
    if (months > 15 && !quarter) continue
    ticks.push({
      t: date.getTime(),
      text:
        date.toLocaleDateString('en-GB', { month: 'short' }) +
        (month === 0 && months > 11 ? ` ${date.getFullYear()}` : ''),
      minor: !quarter,
    })
  }

  const whereLine = (p: StatsPerson) => {
    const stay = t === null ? undefined : covering(p.stays, t)
    return (
      <div className="flex items-baseline gap-2">
        <span
          className="h-3 w-3 shrink-0 translate-y-0.5 rounded-sm"
          style={{
            background: stay ? colorOf(p, stay) : 'transparent',
          }}
        />
        <span className="min-w-0">
          <span className="font-semibold">{who(p)}</span>{' '}
          {stay ? (
            <>
              in {stay.place.city}
              <span className="opacity-70">
                {' · '}
                {/* Still there: no end to show. */}
                {stay.end >= now - 60_000
                  ? `since ${formatDay(stay.start)}`
                  : formatRange(stay.start, stay.end)}
              </span>
            </>
          ) : (
            <span className="opacity-70">hadn&apos;t logged anything yet</span>
          )}
        </span>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="relative grid grid-cols-[3.25rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5">
        <span className="truncate text-right text-xs font-bold">{who(a)}</span>
        <div className="bg-base-100 relative h-6 overflow-hidden rounded-md">
          {row(a)}
        </div>
        <span className="text-right text-xs font-bold">Both</span>
        <div className="relative h-3">
          <span className="bg-base-300 absolute inset-x-0 top-1/2 h-px" />
          {tg.overlaps.map((o) => (
            <span
              key={o.start}
              className="bg-base-content absolute inset-y-0 min-w-0.5 rounded-sm"
              style={{
                left: `${pos(o.start)}%`,
                width: `${pos(o.end) - pos(o.start)}%`,
              }}
            />
          ))}
        </div>
        <span className="truncate text-right text-xs font-bold">{who(b)}</span>
        <div className="bg-base-100 relative h-6 overflow-hidden rounded-md">
          {row(b)}
        </div>
        <span />
        <div className="relative h-5 text-[0.6875rem] opacity-70">
          {ticks.map((tick) => (
            <span
              key={tick.t}
              className={`border-base-300 absolute top-0 border-l pl-1 leading-5 whitespace-nowrap ${tick.minor ? 'max-sm:hidden' : ''}`}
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
          aria-valuemin={from}
          aria-valuemax={now}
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
            onPick(Math.min(now, Math.max(from, (t ?? now) + step)))
          }}
        >
          {overlap && (
            // The whole time together around the picked day.
            <span
              className="border-base-content absolute top-0 bottom-6 -mx-0.5 min-w-1.5 rounded-md border-2"
              style={{
                left: `${pos(overlap.start)}%`,
                width: `${pos(overlap.end) - pos(overlap.start)}%`,
              }}
            />
          )}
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
        className="bg-base-100 rounded-field flex min-h-22 flex-col justify-center gap-1 px-4 py-3 text-sm"
      >
        {t === null ? (
          <span className="opacity-70">
            Slide along the timeline to see where you both were on a day.
          </span>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-2">
              <span className="font-bold">{formatDay(t)}</span>
              {overlap && (
                <span className="badge badge-neutral badge-sm">
                  Together · {formatDays(calendarDays([overlap]))}
                </span>
              )}
            </div>
            {whereLine(a)}
            {whereLine(b)}
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <Swatch color="var(--color-base-300)">Home</Swatch>
        <Swatch color="var(--color-base-content)">Together</Swatch>
        {tg.byPlace.map(({ place }) => (
          <Swatch key={place.key} color={placeColor(place)}>
            {place.city}
          </Swatch>
        ))}
      </div>
    </div>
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

export default TogetherStats
