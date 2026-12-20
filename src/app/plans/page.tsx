'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

import Container from '@/components/Container'
import { useEntryEditor } from '@/components/EntryEditor'
import PlansTimeline from '@/components/PlansTimeline'
import TravelModeIcon from '@/components/TravelModeIcon'
import UserIcon from '@/components/UserIcon'
import { useAuth } from '@/lib/AuthContext'
import { formatTime, toDate } from '@/lib/dates'
import type { LocationEntry } from '@/lib/firebase'
import { useLocations } from '@/lib/LocationContext'
import { isFuture } from '@/lib/locations'
import { listNames, shortName } from '@/lib/names'
import { samePlace } from '@/lib/places'
import { DAY } from '@/lib/stats'
import type { LocationData } from '@/lib/types'

type Plan = { who: LocationData; entry: LocationEntry; time: number }

const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0)

/** "today", "tomorrow", "in 12 days" (by calendar day). */
const inDays = (t: number, now: number) => {
  const days = Math.round((startOfDay(t) - startOfDay(now)) / DAY)
  return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`
}

/** e.g. "Sat 21 Dec", with the year when it isn't this one. */
const dayText = (t: number, now: number) =>
  new Date(t).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(new Date(t).getFullYear() !== new Date(now).getFullYear() && {
      year: 'numeric',
    }),
  })

// Everyone's planned entries (logged for a time still to come), soonest
// first: who is going where next, and who will be there when they arrive.
const PlansPage = () => {
  const { user, loading: authLoading } = useAuth()
  const { locationData, isLoading: locationsLoading, now } = useLocations()
  const router = useRouter()
  const { openAdd, openEdit, askDelete, dialogs } = useEntryEditor()

  useEffect(() => {
    if (!authLoading && !user) router.push('/login')
  }, [authLoading, user, router])

  if (authLoading || locationsLoading || !user) {
    return (
      <div className="flex h-screen items-center justify-center">
        <span className="loading loading-spinner loading-lg"></span>
      </div>
    )
  }

  const nameOf = (u: LocationData) =>
    u.userId === user.uid
      ? 'You'
      : shortName(u.userName, u.customName) || 'Anonymous'

  const plans: Plan[] = locationData
    .flatMap((who) =>
      (who.locations ?? [])
        .filter((entry) => isFuture(entry, now))
        .map((entry) => ({
          who,
          entry,
          time: toDate(entry.createdAt).getTime(),
        }))
    )
    .sort((a, b) => a.time - b.time)

  // Who else is in that city at that moment, going by everyone's entries up
  // to then (their own plans included).
  const thereToo = (plan: Plan) =>
    locationData
      .filter((u) => u.userId !== plan.who.userId)
      .filter((u) =>
        samePlace(
          plan.entry,
          // Entries are newest first.
          (u.locations ?? []).find(
            (l) => toDate(l.createdAt).getTime() <= plan.time
          )
        )
      )
      .map(nameOf)
      // "You" reads best first.
      .sort((a, b) => Number(b === 'You') - Number(a === 'You'))

  return (
    <Container className="text-base-content py-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">Plans</h1>
        <button
          type="button"
          className="btn btn-neutral btn-sm"
          // Starts at tomorrow: the time just has to be still to come.
          onClick={() => openAdd(new Date(Date.now() + DAY))}
        >
          + Add a plan
        </button>
      </div>

      {plans.length === 0 ? (
        <div className="card bg-base-200 shadow-md">
          <div className="card-body text-center">
            <h2 className="card-title justify-center">Nothing planned yet</h2>
            <p className="opacity-80">
              Add where you&apos;re going next. Električky in that city will
              hear about it, and everyone sees it here.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <PlansTimeline
            locationData={locationData}
            meId={user.uid}
            now={now}
          />
          <div className="card bg-base-200 overflow-hidden shadow-md">
            <div className="divide-base-300 divide-y">
              {plans.map((plan) => {
                const { who, entry, time } = plan
                const isOwn = who.userId === user.uid
                const others = thereToo(plan)
                return (
                  <div
                    key={`${who.userId} ${entry.id ?? time}`}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <UserIcon photoURL={who.photoURL} />
                      <div className="min-w-0">
                        <h2 className="text-lg font-medium">
                          <span className="font-bold">{nameOf(who)}</span>
                          {' → '}
                          <TravelModeIcon
                            mode={entry.travelMode}
                            className="mr-1"
                          />
                          {entry.spotName && `${entry.spotName} · `}
                          {entry.city}, {entry.country}
                        </h2>
                        <p className="text-sm">
                          <span className="font-semibold">
                            {dayText(time, now)}
                          </span>
                          <span className="opacity-70">
                            {' • '}
                            {formatTime(entry.createdAt)}
                            {' • '}
                            {inDays(time, now)}
                          </span>
                        </p>
                        {others.length > 0 && (
                          <p className="text-sm opacity-80">
                            🎉 {listNames(others)} will be there
                          </p>
                        )}
                      </div>
                    </div>
                    {isOwn && entry.id && (
                      <div className="flex shrink-0 gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(entry)}
                          className="btn btn-outline btn-sm"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => askDelete(entry.id!)}
                          className="btn btn-error btn-sm"
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}
      {dialogs}
    </Container>
  )
}

export default PlansPage
