'use client'

import { serverTimestamp, Timestamp } from 'firebase/firestore'
import React, { useEffect, useState } from 'react'

import CitySearch from '@/components/CitySearch'
import Container from '@/components/Container'
import RepeatConfirm from '@/components/RepeatConfirm'
import TravelModePicker from '@/components/TravelModePicker'
import { useAuth } from '@/lib/AuthContext'
import { toDateTimeLocal } from '@/lib/dates'
import {
  updateLocationInFirestore,
  writeLocationToFirestore,
} from '@/lib/firebase'
import { useLocations } from '@/lib/LocationContext'
import {
  neighborsAt,
  pastLocations,
  repeatAt,
  repeatNote,
  sameCity,
} from '@/lib/locations'
import { shortName } from '@/lib/names'
import { placeFields } from '@/lib/places'
import { notifyNewEntry } from '@/lib/push'
import { type Here, SPOT_ACCURACY_M, toSpot } from '@/lib/spot'
import { showToast } from '@/lib/toast'
import { DEFAULT_TRAVEL_MODE, TravelMode } from '@/lib/travel'
import { CityOption, isOffline } from '@/lib/utils'

const LocationSelect: React.FC = () => {
  const [selectedCity, setSelectedCity] = useState<CityOption | null>(null)
  // Your GPS reading, when the city came from "Use my current location", and
  // whether this entry's pin shows that exact spot (off for every new entry).
  const [here, setHere] = useState<Here | null>(null)
  const [shareSpot, setShareSpot] = useState(false)
  const [travelMode, setTravelMode] = useState<TravelMode>(DEFAULT_TRAVEL_MODE)
  // Logs default to "now"; the user can opt in to a custom date/time.
  const [customTime, setCustomTime] = useState(false)
  const [dateTime, setDateTime] = useState('')
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The "Log Prague again?" pop-up is open.
  const [confirmRepeat, setConfirmRepeat] = useState(false)
  // After logging: which friends are already in that city (a pop-up that
  // closes itself after a few seconds).
  const [meetMessage, setMeetMessage] = useState<string | null>(null)
  useEffect(() => {
    if (!meetMessage) return
    const timer = setTimeout(() => setMeetMessage(null), 8000)
    return () => clearTimeout(timer)
  }, [meetMessage])
  // Bumped after a successful submit to remount CitySearch and clear its input.
  const [resetKey, setResetKey] = useState(0)
  const { user } = useAuth()
  const { locationData, requestFlyToMyLocation, now } = useLocations()

  // The time this entry would be logged at (now, unless changed).
  const logTime = customTime ? new Date(dateTime).getTime() : now

  // The entries right before and after the log time.
  const myLocations =
    locationData.find((u) => u.userId === user?.uid)?.locations ?? []
  const neighbors =
    selectedCity && !isNaN(logTime) ? neighborsAt(myLocations, logTime) : null

  // Your exact spot: offered for an entry for now made with your location,
  // and possible when the position is precise.
  const spotOffered = !!here && !customTime
  const spotPrecise = !!here && here.accuracy <= SPOT_ACCURACY_M
  const withSpot = spotOffered && spotPrecise && shareSpot
  // Already in that city: the exact spot moves your current pin instead of
  // logging the city again.
  const movesPin = withSpot && sameCity(selectedCity, neighbors?.older)
  // The same city as the entry right before or after: allowed, but asked
  // about first (see RepeatConfirm).
  const repeat = movesPin ? null : repeatAt(myLocations, selectedCity, logTime)
  const repeatWarning =
    repeat && selectedCity ? repeatNote(selectedCity.city, repeat) : null
  const roughness = !here
    ? ''
    : here.accuracy < 1000
      ? `${Math.round(here.accuracy)} m`
      : `${Math.round(here.accuracy / 1000)} km`

  // "Bára is in Vienna too!" when friends' latest entry is that city.
  const friendsThereMessage = (city: CityOption, when: Date | null) => {
    const now = Date.now()
    const names = locationData
      .filter((u) => u.userId !== user?.uid)
      .filter((u) => sameCity(city, pastLocations(u.locations ?? [], now)[0]))
      .map((u) => shortName(u.userName, u.customName) || 'An Električka')
    if (!names.length) return null
    const who =
      names.length === 1
        ? names[0]
        : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
    const verb = names.length === 1 ? 'is' : 'are'
    if (when && when.getTime() > now + 10 * 60 * 1000)
      return `${who} ${verb} in ${city.city} right now.`
    if (when && when.getTime() < now - 3 * 60 * 60 * 1000) return null
    return `🎉 ${who} ${verb} in ${city.city} too!`
  }

  const startCustomTime = () => {
    setDateTime(toDateTimeLocal(new Date()))
    setCustomTime(true)
  }

  const submitLocationToFirestore = async () => {
    setError(null)
    setMeetMessage(null)
    try {
      setIsUploading(true)
      if (!user) throw new Error('User not authenticated')
      if (!selectedCity) throw new Error('No city selected')
      if (isNaN(logTime)) throw new Error('Invalid date/time')
      const when = customTime ? new Date(dateTime) : null
      const spot = withSpot && here ? toSpot(here) : null

      if (movesPin) {
        // Already there: only the pin moves, so nobody gets notified.
        const currentId = neighbors?.older?.id
        if (!currentId || !spot) throw new Error('Nothing to move')
        await updateLocationInFirestore({
          userId: user.uid,
          locationId: currentId,
          locationData: { spot },
        })
        showToast('Your pin moved to your exact spot')
      } else {
        const newLocation = {
          userId: user.uid,
          city: selectedCity.city,
          country: selectedCity.country,
          latitude: selectedCity.latitude,
          longitude: selectedCity.longitude,
          travelMode,
          ...placeFields(selectedCity),
          ...(spot && { spot }),
        }

        const id = await writeLocationToFirestore({
          userId: user.uid,
          locationData: {
            ...newLocation,
            // Server time for "now", but offline the server only sees it
            // once back online (maybe days later), so then the phone's time.
            // Firestore converts a Date itself.
            createdAt:
              when ??
              (isOffline()
                ? new Date()
                : (serverTimestamp() as unknown as Timestamp)),
          },
        })

        // Električky in that city get a notification (for now or planned;
        // not for a repeat, see the arrival route). The new pin shows up by
        // itself: the live data includes our own writes straight away.
        notifyNewEntry(id)
        showToast(
          isOffline()
            ? `${selectedCity.city} is saved on this phone and uploads once you're back online`
            : when && when.getTime() > Date.now()
              ? `Plan for ${selectedCity.city} added`
              : `${selectedCity.city} logged`,
          isOffline() ? { ms: 6000 } : {}
        )
        setMeetMessage(
          // Already there: friends there knew that already.
          repeat && !repeat.next
            ? null
            : friendsThereMessage(selectedCity, when)
        )
      }

      setSelectedCity(null)
      setHere(null)
      setShareSpot(false)
      setTravelMode(DEFAULT_TRAVEL_MODE)
      setCustomTime(false)
      setResetKey((k) => k + 1)
      // Fly the map to the freshly logged pin.
      requestFlyToMyLocation()
    } catch (err) {
      console.error('Error writing location to Firestore:', err)
      setError('Failed to save location')
      showToast('That could not be saved. Please try again.', {
        kind: 'error',
      })
    } finally {
      setIsUploading(false)
    }
  }

  return (
    <>
      <Container className="bg-base-200 rounded-md py-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1">
            <CitySearch
              key={resetKey}
              value={selectedCity}
              onSelect={(city, gps) => {
                setSelectedCity(city)
                setHere(gps ?? null)
              }}
            />
          </div>
          <button
            onClick={() =>
              repeat ? setConfirmRepeat(true) : submitLocationToFirestore()
            }
            disabled={!selectedCity || isUploading || isNaN(logTime)}
            className="btn btn-primary"
          >
            {isUploading
              ? 'Uploading...'
              : movesPin
                ? 'Move my pin here'
                : 'Update Location'}
          </button>
        </div>
        {spotOffered && (
          <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="toggle toggle-sm"
              checked={withSpot}
              disabled={!spotPrecise}
              onChange={(e) => setShareSpot(e.target.checked)}
            />
            <span>
              Show my exact spot on the map
              {!spotPrecise && (
                <span className="opacity-60">
                  {' '}
                  · your position is too rough (±{roughness})
                </span>
              )}
            </span>
          </label>
        )}
        <div className="mt-3">
          <TravelModePicker value={travelMode} onChange={setTravelMode} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="label-text">When:</span>
          {customTime ? (
            <>
              <input
                type="datetime-local"
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                className="input input-bordered input-sm text-base-content w-auto"
              />
              <button
                type="button"
                onClick={() => setCustomTime(false)}
                className="link text-base-content"
              >
                Use now
              </button>
            </>
          ) : (
            <>
              <span className="font-semibold">Now</span>
              <button
                type="button"
                onClick={startCustomTime}
                className="link text-base-content"
              >
                Change
              </button>
            </>
          )}
        </div>
        {(movesPin || repeatWarning) && (
          <div className="text-base-content/70 mt-2 text-sm">
            {movesPin
              ? `You're already in ${selectedCity?.city}, so this just moves your pin to your exact spot.`
              : repeatWarning}
          </div>
        )}
      </Container>
      <RepeatConfirm
        city={selectedCity?.city ?? null}
        note={confirmRepeat ? repeatWarning : null}
        action="Log it again"
        onCancel={() => setConfirmRepeat(false)}
        onConfirm={() => {
          setConfirmRepeat(false)
          submitLocationToFirestore()
        }}
      />
      {error && <div className="text-sm text-red-500">{error}</div>}
      {meetMessage && (
        <div className="pointer-events-none fixed inset-x-0 top-[72px] z-[2000] flex justify-center px-4">
          <div
            role="status"
            className="bg-neutral text-neutral-content rounded-box pointer-events-auto flex max-w-md items-center gap-3 px-5 py-4 text-lg font-semibold shadow-xl motion-safe:animate-[meet-in_0.3s_ease-out]"
          >
            <span>{meetMessage}</span>
            <button
              type="button"
              onClick={() => setMeetMessage(null)}
              className="btn btn-ghost btn-sm btn-circle text-neutral-content"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </>
  )
}

export { LocationSelect }
