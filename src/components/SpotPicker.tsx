'use client'

import React, { useState } from 'react'

import { type NamedSpot, sameSpotName, SPOT_NAME_MAX } from '@/lib/spot'

interface Props {
  value: string
  onChange: (name: string) => void
  // The spots you've named in that city before, to pick with one tap.
  spots: NamedSpot[]
  // Whether a new spot is being named ("+ New spot" is on), for a form that
  // needs to know. Left out, the picker keeps track itself.
  naming?: boolean
  onNaming?: (naming: boolean) => void
}

// How many of your spots show as picks.
const QUICK_SPOTS = 6

// "Spot: [NFTS] [Home] [+ New spot]": the optional spot you're at in the
// picked city (see spot.ts). One of the ones used before, or a new one,
// which opens a box for its name.
const SpotPicker: React.FC<Props> = ({
  value,
  onChange,
  spots,
  naming: namingGiven,
  onNaming,
}) => {
  const [ownAdding, setOwnAdding] = useState(false)
  const adding = namingGiven ?? ownAdding
  const setAdding = (on: boolean) => {
    setOwnAdding(on)
    onNaming?.(on)
  }
  const known = spots.some((spot) => sameSpotName(spot.name, value))
  // Also for a name that isn't one of your spots (yet).
  const naming = adding || (!!value.trim() && !known)

  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="opacity-70">Spot:</span>
        {spots.slice(0, QUICK_SPOTS).map((spot) => {
          const picked = !naming && sameSpotName(spot.name, value)
          return (
            <button
              key={spot.name}
              type="button"
              aria-pressed={picked}
              onClick={() => {
                setAdding(false)
                // Tapping the picked one again takes it off.
                onChange(picked ? '' : spot.name)
              }}
              className={`btn btn-xs font-normal ${picked ? 'btn-neutral' : 'btn-outline'}`}
            >
              {spot.name}
            </button>
          )
        })}
        <button
          type="button"
          aria-pressed={naming}
          onClick={() => {
            setAdding(!naming)
            onChange('')
          }}
          className={`btn btn-xs font-normal ${naming ? 'btn-neutral' : 'btn-ghost'}`}
        >
          + New spot
        </button>
      </div>
      {naming && (
        <input
          type="text"
          // Not an address: keeps the browser's saved addresses out of it.
          name="elektricky-spot"
          autoComplete="off"
          maxLength={SPOT_NAME_MAX}
          autoFocus
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label="The new spot's name"
          placeholder="Name it, like school or a café"
          className="input input-bordered input-sm text-base-content placeholder:text-base-content/50 w-full max-w-xs"
        />
      )}
    </div>
  )
}

/**
 * "Here in Beaconsfield: [NFTS now] [Home] [+ New spot]": all your spots in
 * the city you're in, for the main form. One tap picks the city and the spot
 * together (the everyday home, school, home...); "+ New spot" picks the city
 * and waits for a name.
 */
export const SpotQuickPicks: React.FC<{
  city: string
  spots: NamedSpot[]
  // The spot you're at now, if it has a name: it's marked.
  currentName?: string
  // null: a new spot.
  onPick: (spot: NamedSpot | null) => void
}> = ({ city, spots, currentName, onPick }) => (
  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm">
    <span className="opacity-70">Here in {city}:</span>
    {spots.map((spot) => (
      <button
        key={spot.name}
        type="button"
        // Keeps the search box from losing focus (and clearing) mid-tap.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onPick(spot)}
        className="btn btn-outline btn-xs font-normal"
      >
        {spot.name}
        {!!currentName && sameSpotName(spot.name, currentName) && (
          <span className="opacity-60">now</span>
        )}
      </button>
    ))}
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onPick(null)}
      className="btn btn-ghost btn-xs font-normal"
    >
      + New spot
    </button>
  </div>
)

export default SpotPicker
