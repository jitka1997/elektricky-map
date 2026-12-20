'use client'

import { serverTimestamp, Timestamp } from 'firebase/firestore'
import React, { useEffect, useState } from 'react'

import CitySearch from '@/components/CitySearch'
import Container from '@/components/Container'
import RepeatConfirm from '@/components/RepeatConfirm'
import SpotPicker, { SpotQuickPicks } from '@/components/SpotPicker'
import SpotPin from '@/components/SpotPin'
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
import {
  cleanSpotName,
  type Here,
  type NamedSpot,
  pinOfSpot,
  sameSpotName,
  type Spot,
  SPOT_ACCURACY_M,
  spotsIn,
  toSpot,
} from '@/lib/spot'
import { showToast } from '@/lib/toast'
import { DEFAULT_TRAVEL_MODE, TravelMode } from '@/lib/travel'
import { CityOption, isOffline } from '@/lib/utils'

// A step of the form sliding in under the one just answered.
const UNROLL = 'motion-safe:animate-[unroll_0.25s_ease-out]'

const LocationSelect: React.FC = () => {
  const [selectedCity, setSelectedCity] = useState<CityOption | null>(null)
  // Your GPS reading, when the city came from "Use my current location", and
  // whether this entry's pin shows an exact spot (null: not switched yet).
  const [here, setHere] = useState<Here | null>(null)
  const [shareSpot, setShareSpot] = useState<boolean | null>(null)
  // The exact spot chosen on the map (see SpotPin): it wins over the others.
  const [pickedPin, setPickedPin] = useState<Spot | null>(null)
  // The spot's name, as typed ("Where in Beaconsfield?").
  const [spotName, setSpotName] = useState('')
  // "+ New spot" is on: a new spot is being named.
  const [namingSpot, setNamingSpot] = useState(false)
  // How you travelled (null: not answered yet).
  const [travelMode, setTravelMode] = useState<TravelMode | null>(null)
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

  // Where you are now, and your spots in that city: one tap picks the
  // city and the spot together (for the everyday home, school, home...), or
  // the city with a new spot to name.
  const current = pastLocations(myLocations, now)[0]
  const spotsHere = current ? spotsIn(myLocations, current).slice(0, 5) : []
  const pickSpotHere = (spot: NamedSpot | null) => {
    if (!current) return
    setSelectedCity({
      city: current.city,
      country: current.country,
      latitude: current.latitude,
      longitude: current.longitude,
      placeId: current.placeId,
      countryCode: current.countryCode,
    })
    setHere(null)
    setShareSpot(null)
    setPickedPin(null)
    setSpotName(spot?.name ?? '')
    setNamingSpot(!spot)
    // Remounts the search box, so it shows the city.
    setResetKey((k) => k + 1)
  }

  // The spots you've named in the picked city, and where the one typed now
  // was pinned on the map before (if it was).
  const name = cleanSpotName(spotName)
  const mySpots = selectedCity ? spotsIn(myLocations, selectedCity) : []
  const savedPin = selectedCity
    ? pinOfSpot(myLocations, selectedCity, name)
    : undefined

  // Your exact spot. Your position can give it: for an entry for now made
  // with your location, when the position is precise.
  const gpsOffered = !!here && !customTime
  const gpsPrecise = !!here && here.accuracy <= SPOT_ACCURACY_M
  const gpsPin = gpsOffered && gpsPrecise && here ? toSpot(here) : null
  // A spot with a name always has a pin (or everything in a city would sit
  // on the same point): where it was pinned before, else where you are now.
  // Without either, it has to be chosen on the map first (`needsPin`).
  const namedPin = name ? (savedPin ?? gpsPin) : null
  // Without a name, your position is only shown when switched on.
  const spotOffered = !name && !pickedPin && gpsOffered
  const switchedOn = !name && !!gpsPin && !!shareSpot
  // A spot chosen on the map (see SpotPin) replaces the others.
  const pin = pickedPin ?? namedPin ?? (switchedOn ? gpsPin : null)
  const withSpot = !!pin
  const needsPin = !!name && !pin
  // The pin is the one the named spot already had.
  const pinFromBefore = !pickedPin && !!name && !!savedPin
  // Already there (the same city and spot): a new exact spot moves your
  // current pin instead of logging it again.
  const movesPin =
    withSpot &&
    !pinFromBefore &&
    sameCity(selectedCity, neighbors?.older) &&
    sameSpotName(name, neighbors?.older?.spotName)
  // The same city and spot as the entry right before or after: allowed, but
  // asked about first (see RepeatConfirm).
  const repeat = movesPin
    ? null
    : repeatAt(myLocations, selectedCity, logTime, undefined, name)
  // Going to another spot in the city you're in: how you travelled isn't
  // asked (no trip between cities is counted for it). Logging the very same
  // place again still asks, since that's how a travel mode gets corrected.
  const staysInCity = sameCity(selectedCity, neighbors?.older) && !repeat
  // The steps of the form. "Where" is answered once a city is picked and a
  // spot that's being added has its name and pin; "how" once a travel mode
  // is tapped (or isn't asked).
  const whereDone = !!selectedCity && !needsPin && !(namingSpot && !name)
  const howDone = staysInCity || travelMode !== null
  // "When" stays once its time is being changed, even if the new time brings
  // "how" back (another city came before it); the button then waits for it.
  const showWhen = whereDone && (howDone || customTime)
  // What this entry logs: the spot if it has a name, otherwise the city.
  const placeLabel = name || selectedCity?.city || ''
  const repeatWarning = repeat ? repeatNote(placeLabel, repeat, !!name) : null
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
      const spot = withSpot ? pin : null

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
          travelMode: travelMode ?? DEFAULT_TRAVEL_MODE,
          ...placeFields(selectedCity),
          ...(name && { spotName: name }),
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
            ? `${placeLabel} is saved on this phone and uploads once you're back online`
            : when && when.getTime() > Date.now()
              ? `Plan for ${selectedCity.city} added`
              : `${placeLabel} logged`,
          isOffline() ? { ms: 6000 } : {}
        )
        setMeetMessage(
          // Already in that city: friends there knew that already.
          sameCity(selectedCity, neighbors?.older)
            ? null
            : friendsThereMessage(selectedCity, when)
        )
      }

      setSelectedCity(null)
      setHere(null)
      setShareSpot(null)
      setPickedPin(null)
      setSpotName('')
      setNamingSpot(false)
      setTravelMode(null)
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
        {/* Read from the top, and each step unrolls once the one before is
            answered: where (the city, and a spot if you like), how you
            travelled, then when and the button. */}
        <div className="flex flex-col gap-3">
          <h2 className="font-semibold">Where are you?</h2>
          <CitySearch
            key={resetKey}
            value={selectedCity}
            onSelect={(city, gps) => {
              setSelectedCity(city)
              setHere(gps ?? null)
              // A spot belongs to its city.
              setSpotName('')
              setNamingSpot(false)
              setShareSpot(null)
              setPickedPin(null)
              // A new place, a new trip.
              setTravelMode(null)
            }}
            // A favourite that's a named spot: the city with the spot picked.
            onSelectSpot={(city, spot) => {
              setSelectedCity(city)
              setHere(null)
              setSpotName(spot)
              setNamingSpot(false)
              setShareSpot(null)
              setPickedPin(null)
              setTravelMode(null)
            }}
            quickPicks={
              current && (
                <SpotQuickPicks
                  city={current.city}
                  spots={spotsHere}
                  currentName={current.spotName}
                  onPick={pickSpotHere}
                />
              )
            }
          />
          {selectedCity && (
            <>
              <SpotPicker
                // A fresh one per city.
                key={selectedCity.placeId ?? selectedCity.city}
                value={spotName}
                onChange={setSpotName}
                spots={mySpots}
                naming={namingSpot}
                onNaming={setNamingSpot}
              />
              {spotOffered && (
                <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="toggle toggle-sm"
                    checked={switchedOn}
                    disabled={!gpsPin}
                    onChange={(e) => setShareSpot(e.target.checked)}
                  />
                  <span>
                    Show my exact spot on the map
                    {!gpsPin && (
                      <span className="opacity-60">
                        {' '}
                        · your position is too rough (±{roughness})
                      </span>
                    )}
                  </span>
                </label>
              )}
              {/* The pin's line: for a spot with a name (which needs one),
                  or once an entry without a name has a pin to move. */}
              {(!!name || withSpot) && (
                <SpotPin
                  city={selectedCity}
                  pin={pickedPin}
                  onChange={setPickedPin}
                  // Without a pin yet, the map opens where you are (even if
                  // that's only roughly known).
                  start={pin ?? (gpsOffered ? here : null)}
                  hasPin={withSpot}
                  status={
                    !name
                      ? undefined
                      : savedPin
                        ? `📍 ${name} is pinned where you put it before`
                        : gpsPin
                          ? `📍 ${name} gets its pin where you are now`
                          : undefined
                  }
                  name={name}
                  required={needsPin}
                />
              )}
            </>
          )}
          {whereDone && !staysInCity && (
            <div className={UNROLL}>
              <TravelModePicker value={travelMode} onChange={setTravelMode} />
            </div>
          )}
          {showWhen && (
            <div className={`flex flex-col gap-3 ${UNROLL}`}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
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
                <div className="text-base-content/70 text-sm">
                  {movesPin
                    ? `You're already ${name ? 'at' : 'in'} ${placeLabel}, so this just moves your pin to your exact spot.`
                    : repeatWarning}
                </div>
              )}
              <button
                onClick={() =>
                  repeat ? setConfirmRepeat(true) : submitLocationToFirestore()
                }
                disabled={isUploading || isNaN(logTime) || !howDone}
                className="btn btn-primary w-full sm:w-auto sm:self-start"
              >
                {isUploading
                  ? 'Uploading...'
                  : movesPin
                    ? 'Move my pin here'
                    : 'Update Location'}
              </button>
            </div>
          )}
        </div>
      </Container>
      <RepeatConfirm
        city={placeLabel || null}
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
