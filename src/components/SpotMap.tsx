'use client'

import 'leaflet/dist/leaflet.css'

import React from 'react'
import { MapContainer, TileLayer, useMapEvents } from 'react-leaflet'

import type { Spot } from '@/lib/spot'

// Reports the middle of the map whenever it moves.
const WatchCenter = ({ onMove }: { onMove: (center: Spot) => void }) => {
  const map = useMapEvents({
    move: () => {
      const center = map.getCenter().wrap()
      onMove({ latitude: center.lat, longitude: center.lng })
    },
  })
  return null
}

/**
 * A small map with a pin fixed in its middle: you move the map under the pin
 * (easier on a phone than tapping the right point). Loaded only in the
 * browser, like the main map (see SpotPin).
 */
const SpotMap: React.FC<{
  start: Spot
  zoom: number
  onMove: (center: Spot) => void
}> = ({ start, zoom, onMove }) => (
  // `isolate`: keeps the map's own layers below the pin and inside this box.
  <div className="rounded-box relative isolate h-[50vh] max-h-[420px] min-h-[260px] overflow-hidden">
    <MapContainer
      center={[start.latitude, start.longitude]}
      zoom={zoom}
      scrollWheelZoom={true}
      style={{ height: '100%', width: '100%' }}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <WatchCenter onMove={onMove} />
    </MapContainer>
    {/* The pin's tip sits exactly on the middle of the map. */}
    <svg
      viewBox="0 0 32 42"
      aria-hidden="true"
      className="pointer-events-none absolute top-1/2 left-1/2 z-[1000] h-[42px] w-8 -translate-x-1/2 -translate-y-full drop-shadow-md"
    >
      <path
        d="M16 41C16 41 30 25.5 30 15A14 14 0 0 0 2 15C2 25.5 16 41 16 41Z"
        fill="#c2410c"
        stroke="#ffffff"
        strokeWidth="2"
      />
      <circle cx="16" cy="15" r="5" fill="#ffffff" />
    </svg>
  </div>
)

export default SpotMap
