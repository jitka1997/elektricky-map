'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect } from 'react'

import Container from '@/components/Container'
import { useEntryEditor } from '@/components/EntryEditor'
import TravelModeIcon from '@/components/TravelModeIcon'
import UserIcon from '@/components/UserIcon'
import { useAuth } from '@/lib/AuthContext'
import { formatDate, formatTime } from '@/lib/dates'
import { useLocations } from '@/lib/LocationContext'
import { pastLocations } from '@/lib/locations'
import { shortName } from '@/lib/names'
import { plural } from '@/lib/stats'

const HistoryView = () => {
  const { user, loading: authLoading } = useAuth()
  const { locationData, isLoading: locationsLoading, now } = useLocations()
  const router = useRouter()

  // User cards that are expanded live in the URL (?open=id1,id2), so a
  // refresh, a link or coming back from another page keeps them open.
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const expanded = new Set(searchParams.get('open')?.split(',').filter(Boolean))
  const { openAdd, openEdit, askDelete, dialogs } = useEntryEditor()

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login')
    }
  }, [authLoading, user, router])

  const loading = authLoading || locationsLoading

  if (loading || !user) {
    return (
      <div className="flex h-screen items-center justify-center">
        <span className="loading loading-spinner loading-lg"></span>
      </div>
    )
  }

  const toggleExpanded = (id: string) => {
    const next = new Set(expanded)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    const params = new URLSearchParams(searchParams.toString())
    if (next.size) params.set('open', [...next].join(','))
    else params.delete('open')
    const query = params.toString()
    // Only the URL changes, so the browser's history is enough (Next.js
    // follows it); the router can wait on the server first. Replace, not
    // push: opening a card isn't a step you'd go Back through.
    window.history.replaceState(
      null,
      '',
      query ? `${pathname}?${query}` : pathname
    )
  }

  // Filter out users with no location data
  const usersWithLocations = locationData.filter(
    (userData) => userData.locations && userData.locations.length > 0
  )

  if (usersWithLocations.length === 0) {
    return (
      <Container className="text-base-content py-8">
        <div className="card bg-base-200 shadow-md">
          <div className="card-body text-center">
            <h2 className="card-title justify-center">No Locations Found</h2>
            <p>No location data available.</p>
          </div>
        </div>
      </Container>
    )
  }

  return (
    <Container className="text-base-content py-8">
      <h1 className="mb-8 text-3xl font-bold">Location History</h1>

      <div className="space-y-10">
        {usersWithLocations.map((userData, userIndex) => {
          // User information
          const { userId, userName, customName, photoURL } = userData
          // Planned entries have their own page (Plans).
          const locations = pastLocations(userData.locations, now)
          const planned = userData.locations.length - locations.length
          const cardId = userId || String(userIndex)
          const isCollapsed = !expanded.has(cardId)
          const isOwn = userId === user.uid

          const firstName = shortName(userName, customName)
          const title = isOwn
            ? firstName
              ? `${firstName} (You)`
              : 'You'
            : firstName || 'Anonymous'

          return (
            <div
              key={cardId}
              className="card bg-base-200 overflow-hidden shadow-md"
            >
              <div className="card-body p-0">
                {/* User Header — click to collapse/expand */}
                <div className="bg-base-300 flex w-full items-center gap-2 p-4">
                  <button
                    type="button"
                    onClick={() => toggleExpanded(cardId)}
                    aria-expanded={!isCollapsed}
                    className="flex flex-1 items-center gap-3 text-left transition-opacity hover:opacity-80"
                  >
                    <UserIcon photoURL={photoURL} />
                    <div className="flex-1">
                      <h2 className="card-title">{title}</h2>
                      <p className="text-sm opacity-70">
                        {plural(locations.length, 'location')} logged
                        {planned > 0 && ` · ${planned} planned`}
                      </p>
                    </div>
                  </button>
                  {isOwn && (
                    <button
                      type="button"
                      onClick={() => openAdd()}
                      aria-label="Add a location entry"
                      title="Add entry"
                      className="btn btn-outline btn-sm btn-circle text-lg"
                    >
                      +
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleExpanded(cardId)}
                    aria-label={isCollapsed ? 'Expand' : 'Collapse'}
                    className="ml-3 transition-opacity hover:opacity-80"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                      strokeWidth={2}
                      stroke="currentColor"
                      className={`h-5 w-5 transition-transform ${
                        isCollapsed ? '' : 'rotate-180'
                      }`}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="m19.5 8.25-7.5 7.5-7.5-7.5"
                      />
                    </svg>
                  </button>
                </div>

                {/* Location Listings */}
                {!isCollapsed && (
                  <div className="divide-base-300 max-h-[55vh] divide-y overflow-y-auto">
                    {planned > 0 && (
                      <Link href="/plans" className="link block p-4 text-sm">
                        {plural(planned, 'planned trip')} in Plans →
                      </Link>
                    )}
                    {locations.map((location, locationIndex) => {
                      const formattedDate = formatDate(location.createdAt)
                      const formattedTime = formatTime(location.createdAt)

                      return (
                        <div key={location.id || locationIndex} className="p-4">
                          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
                            <div>
                              <h3 className="text-lg font-medium">
                                <TravelModeIcon
                                  mode={location.travelMode}
                                  className="mr-1"
                                />
                                {location.spotName ? (
                                  <>
                                    {location.spotName}
                                    <span className="font-normal opacity-70">
                                      {' '}
                                      · {location.city}, {location.country}
                                    </span>
                                  </>
                                ) : (
                                  `${location.city}, ${location.country}`
                                )}
                              </h3>
                              <div className="flex items-center text-sm opacity-70">
                                {formattedDate} • {formattedTime}
                                {location.spot && (
                                  <span className="badge badge-outline badge-sm ml-2">
                                    exact spot
                                  </span>
                                )}
                              </div>
                            </div>
                            {isOwn && location.id && (
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => openEdit(location)}
                                  className="btn btn-outline btn-sm"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => askDelete(location.id!)}
                                  className="btn btn-error btn-sm"
                                >
                                  Delete
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {dialogs}
    </Container>
  )
}

// Reading the URL needs a Suspense boundary for the production build.
const HistoryPage = () => (
  <Suspense
    fallback={
      <div className="flex h-screen items-center justify-center">
        <span className="loading loading-spinner loading-lg"></span>
      </div>
    }
  >
    <HistoryView />
  </Suspense>
)

export default HistoryPage
