'use client'

import dynamic from 'next/dynamic'
import React, { useState } from 'react'

import { type Spot, toSpot } from '@/lib/spot'
import { kmBetween, NEARBY_RADIUS_KM } from '@/lib/utils'

const SpotMap = dynamic(() => import('@/components/SpotMap'), {
  loading: () => (
    <div className="rounded-box bg-base-200 flex h-[50vh] max-h-[420px] min-h-[260px] items-center justify-center text-sm">
      Loading map...
    </div>
  ),
  ssr: false,
})

// Street level when there's a pin to start from; otherwise the whole town.
const PIN_ZOOM = 17
const CITY_ZOOM = 14

interface Props {
  city: { city: string; latitude: number; longitude: number }
  // The pin chosen on the map here (null: none).
  pin: Spot | null
  onChange: (pin: Spot | null) => void
  // Where the map opens when nothing is chosen yet: a pin the entry already
  // has or could have (your position, where the spot was pinned before).
  // Without one, the city's centre.
  start?: Spot | null
  // The entry shows an exact spot even without choosing one here, and a
  // line saying which (for a named spot).
  hasPin?: boolean
  status?: string
  // The spot's name, if it has one. A named spot needs a pin: `required`
  // asks for it when it has none yet.
  name?: string
  required?: boolean
}

/**
 * Choosing an entry's exact spot on a map, for when you aren't there to use
 * your location (or it's too rough): a line in the form, and the window with
 * the map. The pin is saved like any exact spot (see spot.ts).
 */
const SpotPin: React.FC<Props> = ({
  city,
  pin,
  onChange,
  start,
  hasPin,
  status,
  name,
  required,
}) => {
  const [open, setOpen] = useState(false)
  // The middle of the map while the window is open.
  const [center, setCenter] = useState<Spot | null>(null)

  const from = pin ?? start ?? city
  const zoom = pin || start ? PIN_ZOOM : CITY_ZOOM
  const at = center ?? from
  // An exact spot belongs to its city (the same limit as "Use my current
  // location" and editing an entry's city).
  const tooFar =
    kmBetween(at.latitude, at.longitude, city.latitude, city.longitude) >
    NEARBY_RADIUS_KM

  const close = () => {
    setOpen(false)
    setCenter(null)
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        {pin ? (
          <>
            <span>📍 Pin chosen on the map</span>
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="link text-base-content"
            >
              Move it
            </button>
            <button
              type="button"
              onClick={() => onChange(null)}
              className="link text-base-content"
            >
              Remove
            </button>
          </>
        ) : required ? (
          <>
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="btn btn-outline btn-sm"
            >
              📍 Choose where {name} is on the map
            </button>
            <span className="w-full opacity-70">
              A spot with a name needs its place on the map. You only choose it
              once.
            </span>
          </>
        ) : (
          <>
            {status && <span>{status}</span>}
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="link text-base-content"
            >
              {hasPin
                ? 'Move the pin on the map'
                : '📍 Choose the exact spot on the map'}
            </button>
          </>
        )}
      </div>

      {open && (
        // Above the map, and above the edit window that can open this.
        <div className="modal modal-open z-[2050]">
          <div className="modal-box flex flex-col gap-3">
            <div>
              <h3 className="text-lg font-bold">
                {name ? `Where is ${name}?` : `Where in ${city.city}?`}
              </h3>
              <p className="text-sm opacity-70">
                Move the map until the pin is on your spot. The other Električky
                will see it there.
              </p>
            </div>
            <SpotMap start={from} zoom={zoom} onMove={setCenter} />
            {tooFar && (
              <p className="text-sm">
                That&apos;s too far from {city.city} to be a spot there.
              </p>
            )}
            <div className="modal-action mt-0">
              <button type="button" className="btn btn-ghost" onClick={close}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={tooFar}
                onClick={() => {
                  onChange(toSpot(at))
                  close()
                }}
              >
                Put my pin here
              </button>
            </div>
          </div>
          <button
            type="button"
            className="modal-backdrop"
            aria-label="Close"
            onClick={close}
          />
        </div>
      )}
    </>
  )
}

export default SpotPin
