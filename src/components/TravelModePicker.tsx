'use client'

import React from 'react'

import TravelModeIcon from '@/components/TravelModeIcon'
import { TRAVEL_MODES, TravelMode } from '@/lib/travel'

interface Props {
  // null: none chosen yet.
  value: TravelMode | null
  onChange: (mode: TravelMode) => void
  label?: string
}

const TravelModePicker: React.FC<Props> = ({
  value,
  onChange,
  label = 'How did you travel?',
}) => {
  return (
    <div className="flex flex-col gap-1">
      <span className="label-text text-sm">{label}</span>
      {/* Narrow enough for all eight to fit one row on a phone. */}
      <div className="flex flex-wrap gap-1.5 sm:gap-2">
        {TRAVEL_MODES.map((mode) => (
          <button
            key={mode.value}
            type="button"
            onClick={() => onChange(mode.value)}
            aria-pressed={value === mode.value}
            title={mode.label}
            className={`btn btn-sm max-sm:px-2 ${
              value === mode.value ? 'btn-neutral' : 'btn-outline'
            }`}
          >
            <TravelModeIcon mode={mode.value} />
            <span className="hidden sm:inline">{mode.label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export default TravelModePicker
