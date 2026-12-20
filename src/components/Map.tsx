'use client'

import 'leaflet/dist/leaflet.css'

import L from 'leaflet'
import { useSearchParams } from 'next/navigation'
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react'
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from 'react-leaflet'

import RecordOverlay from '@/components/RecordOverlay'
import TravelModeIcon from '@/components/TravelModeIcon'
import { useAuth } from '@/lib/AuthContext'
import { formatDate, formatTime, toDate } from '@/lib/dates'
import { useLocations } from '@/lib/LocationContext'
import { pastLocations } from '@/lib/locations'
import { shortName } from '@/lib/names'
import { pinOf } from '@/lib/spot'
import { aheadText, localTimeAt } from '@/lib/timezones'
import { journeyImage, travelIcon, TravelMode } from '@/lib/travel'
import type { LocationData } from '@/lib/types'

// Street level, for a pin on someone's exact spot.
const SPOT_ZOOM = 16

// Function to create custom icon from user's photo URL
const createUserIcon = (photoURL: string | null) => {
  // Use default icon if no photo URL is provided
  if (!photoURL) {
    return new L.Icon({
      iconUrl: 'https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon.png',
      iconRetinaUrl:
        'https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon-2x.png',
      shadowUrl:
        'https://unpkg.com/leaflet@1.7.1/dist/images/marker-shadow.png',
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
      shadowSize: [41, 41],
    })
  }

  // Use an <img> with referrerpolicy="no-referrer" rather than a CSS
  // background-image: Google profile photos (lh3.googleusercontent.com) reject
  // requests that send a referrer header, which background-image always does.
  return L.divIcon({
    html: `<img src="${photoURL}" referrerpolicy="no-referrer" style="width:40px;height:40px;border-radius:50%;border:2px solid gray;box-shadow:0 1px 3px rgba(0,0,0,0.3);object-fit:cover;" />`,
    className: 'user-photo-icon',
    iconSize: [40, 40],
    iconAnchor: [20, 40],
    popupAnchor: [0, -40],
  })
}

const LocationMarker = ({ at, past }: { at: number; past: boolean }) => {
  const map = useMap()
  const { user } = useAuth()
  const { locationData, flySignal } = useLocations()
  const didMount = useRef(false)

  // The current user's most recent location up to the time shown (newest-
  // first; future / planned entries are skipped), or undefined if none.
  const myLocation = pastLocations(
    locationData.find((u) => u.userId === user?.uid)?.locations ?? [],
    at
  )[0]

  // Zoomed in to street level when the pin is on your exact spot.
  const flyToMyLocation = () => {
    if (!myLocation) return
    const pin = past ? myLocation : pinOf(myLocation)
    map.flyTo(
      [pin.latitude, pin.longitude],
      myLocation.spot && !past ? SPOT_ZOOM : 5
    )
  }

  // Fly to the user's pin whenever flySignal is bumped (e.g. after logging a
  // new location). Skip the initial mount so it only fires on real requests.
  useEffect(() => {
    if (!didMount.current) {
      didMount.current = true
      return
    }
    flyToMyLocation()
    // Only react to flySignal changes, not to every location/map update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flySignal])

  // Nothing to fly to — hide the button entirely.
  if (!myLocation) return null

  return (
    <button
      onClick={flyToMyLocation}
      className="btn btn-neutral btn-xs pointer-events-auto rounded-full"
    >
      Fly to my location
    </button>
  )
}

type BaseMarker = {
  userId: string
  userName: string | null
  customName: string | null
  photoURL: string | null
  lat: number
  lng: number
  // On the user's exact spot, not the city.
  exact: boolean
  city: string
  country: string
  // Where in the city, if they named it.
  spotName?: string
  createdAt: Date
}

// Distance (in pixels) each avatar is pushed from the shared center when
// several users share the same city.
const SPREAD_RADIUS_PX = 8
// Pins closer than this on screen (in pixels) are spread out too, like pins in
// the same city: about the gap between spread-out pins.
const OVERLAP_PX = 24

const UserMarkers = ({
  hiddenUserId,
  at,
  past,
}: {
  hiddenUserId: string | null
  // The time shown (now, unless the time bar is moved back), and whether
  // that's a time in the past.
  at: number
  past: boolean
}) => {
  const map = useMap()
  const { user } = useAuth()
  const { locationData } = useLocations()
  // Re-render on zoom so the pixel-based spread stays correct at every zoom.
  const [, forceRerender] = useReducer((n: number) => n + 1, 0)

  useEffect(() => {
    map.on('zoomend', forceRerender)
    return () => {
      map.off('zoomend', forceRerender)
    }
  }, [map])

  // One marker per user: their most recent location up to the time shown
  // (future entries aren't shown). The user whose journey is currently playing
  // is hidden so only their animated marker shows.
  const base: BaseMarker[] = []
  for (const u of locationData) {
    if (u.userId === hiddenUserId) continue
    const loc = pastLocations(u.locations ?? [], at)[0]
    if (!loc) continue
    // An exact spot only shows while it's where you are now: looking back in
    // time, pins sit on the city.
    const pin = past ? loc : pinOf(loc)
    base.push({
      userId: u.userId,
      userName: u.userName,
      customName: u.customName ?? null,
      photoURL: u.photoURL,
      lat: pin.latitude,
      lng: pin.longitude,
      exact: !past && !!loc.spot,
      city: loc.city,
      country: loc.country,
      spotName: loc.spotName,
      createdAt:
        loc.createdAt instanceof Date ? loc.createdAt : loc.createdAt.toDate(),
    })
  }

  // Group users whose pins would sit on top of each other at this zoom: the
  // same city, the same exact spot, or an exact spot near someone at the city
  // centre. (Each pin joins the group of any pin close to it.)
  const zoom = map.getZoom()
  const points = base.map((m) => map.project([m.lat, m.lng], zoom))
  const groupOf = base.map((_, i) => i)
  const find = (i: number): number =>
    groupOf[i] === i ? i : (groupOf[i] = find(groupOf[i]))
  points.forEach((p, i) => {
    for (let j = 0; j < i; j++)
      if (p.distanceTo(points[j]) < OVERLAP_PX) groupOf[find(i)] = find(j)
  })
  // (Plain object, not a Map — the component is named `Map` and shadows it.)
  const groups: Record<number, number[]> = {}
  base.forEach((_, i) => (groups[find(i)] ??= []).push(i))

  const placed: (BaseMarker & { renderLat: number; renderLng: number })[] = []
  for (const members of Object.values(groups)) {
    const arr = members.map((i) => base[i])
    if (arr.length === 1) {
      placed.push({ ...arr[0], renderLat: arr[0].lat, renderLng: arr[0].lng })
      continue
    }
    // Fan the group out into a circle around its middle, using pixel offsets
    // so the spacing looks consistent regardless of zoom.
    const center = members
      .reduce((sum, i) => sum.add(points[i]), L.point(0, 0))
      .divideBy(members.length)
    const radius = SPREAD_RADIUS_PX + arr.length * 2
    arr.forEach((m, i) => {
      const angle = (2 * Math.PI * i) / arr.length
      const point = L.point(
        center.x + radius * Math.cos(angle),
        center.y + radius * Math.sin(angle)
      )
      const ll = map.unproject(point, zoom)
      placed.push({ ...m, renderLat: ll.lat, renderLng: ll.lng })
    })
  }

  // First name, with "(You)" appended for the current user.
  const nameLabel = (m: BaseMarker) => {
    const first = shortName(m.userName, m.customName)
    if (m.userId === user?.uid) return first ? `${first} (You)` : 'You'
    return first || 'Anonymous'
  }

  return (
    <>
      {placed.map((m) => (
        <Marker
          key={m.userId}
          position={[m.renderLat, m.renderLng]}
          icon={createUserIcon(m.photoURL)}
        >
          <Popup>
            <div className="flex flex-col items-center">
              <div className="font-semibold">{nameLabel(m)}</div>
              {m.spotName && <div className="font-semibold">{m.spotName}</div>}
              <div>
                {m.city}, {m.country}
              </div>
              {m.exact && (
                <button
                  type="button"
                  className="link text-xs"
                  onClick={() => map.flyTo([m.lat, m.lng], SPOT_ZOOM)}
                >
                  📍 Exact spot · zoom in
                </button>
              )}
              {!past && (
                <LocalTime marker={m} at={at} isMe={m.userId === user?.uid} />
              )}
              <div className="text-xs text-gray-500">
                {past ? 'Here since' : 'Last seen'}: {formatDate(m.createdAt)},{' '}
                {formatTime(m.createdAt)}
              </div>
            </div>
          </Popup>
        </Marker>
      ))}
    </>
  )
}

// What time it is where a pin is, and how far that is from your own clock.
const LocalTime = ({
  marker,
  at,
  isMe,
}: {
  marker: BaseMarker
  at: number
  isMe: boolean
}) => {
  const local = localTimeAt(marker.lat, marker.lng, at)
  if (!local) return null
  return (
    <div className="text-xs">
      🕒 {local.time}
      {local.day > 0 ? ' tomorrow' : local.day < 0 ? ' yesterday' : ''}
      {!isMe && ` · ${aheadText(local.ahead)}`}
    </div>
  )
}

// A marker showing the current travel mode (custom image or emoji), used by the
// journey player. The glyph sits in a `.journey-glyph` span that gets rotated /
// flipped to face the travel direction (see orientGlyph).
const makeModeIcon = (mode?: TravelMode) => {
  const image = journeyImage(mode)
  const glyph = image
    ? `<img src="${image}" alt="" style="width:28px;height:28px;object-fit:contain" />`
    : `<div style="font-size:26px;line-height:1">${travelIcon(mode)}</div>`
  return L.divIcon({
    html: `<span class="journey-glyph" style="display:inline-block;filter:drop-shadow(0 1px 2px rgba(0,0,0,0.45));transition:transform 0.08s linear">${glyph}</span>`,
    className: 'journey-marker',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  })
}

// How the moving icon orients to the travel direction:
//   rotate — nose follows the heading (plane)
//   flip   — face left/right only, never upside down (side-view vehicles)
//   none   — front-view icons stay upright (train, tram/other)
const TURN: Record<TravelMode, 'rotate' | 'flip' | 'none'> = {
  plane: 'rotate',
  car: 'flip',
  bus: 'flip',
  ship: 'flip',
  bike: 'flip',
  walk: 'flip',
  train: 'none',
  other: 'none',
}

// Orient a glyph element from the on-screen travel direction (dx, dy pixels).
const orientGlyph = (
  el: HTMLElement,
  mode: TravelMode | undefined,
  dx: number,
  dy: number
) => {
  const turn = TURN[mode ?? 'other']
  if (turn === 'rotate') {
    // The plane emoji rests pointing north-east (~-45°); offset so its nose
    // follows the heading.
    el.style.transform = `rotate(${(Math.atan2(dy, dx) * 180) / Math.PI + 45}deg)`
  } else if (turn === 'flip') {
    // Vehicle emojis face left by default; mirror when travelling rightward.
    // Keep the current facing while moving near-vertically (dx ~ 0).
    if (dx > 0.5) el.style.transform = 'scaleX(-1)'
    else if (dx < -0.5) el.style.transform = 'scaleX(1)'
  } else {
    el.style.transform = ''
  }
}

const lerp = (a: L.LatLng, b: L.LatLng, t: number) =>
  L.latLng(a.lat + (b.lat - a.lat) * t, a.lng + (b.lng - a.lng) * t)

// Control point for a quadratic bezier that bows a flight path sideways.
const arcControl = (a: L.LatLng, b: L.LatLng) => {
  const dLat = b.lat - a.lat
  const dLng = b.lng - a.lng
  const curve = 0.18
  return L.latLng(
    (a.lat + b.lat) / 2 - dLng * curve,
    (a.lng + b.lng) / 2 + dLat * curve
  )
}

const bezier = (a: L.LatLng, c: L.LatLng, b: L.LatLng, t: number) => {
  const mt = 1 - t
  return L.latLng(
    mt * mt * a.lat + 2 * mt * t * c.lat + t * t * b.lat,
    mt * mt * a.lng + 2 * mt * t * c.lng + t * t * b.lng
  )
}

type JourneyStop = {
  lat: number
  lng: number
  time: number
  travelMode?: TravelMode
}

// Where a journey can start from, and how fast it can play.
const JOURNEY_FROM = [
  { value: 'all', label: 'All time' },
  { value: 'year', label: 'This year' },
  { value: '3m', label: 'Last 3 months' },
  { value: '1m', label: 'Last month' },
] as const
type JourneyFrom = (typeof JOURNEY_FROM)[number]['value']
const DAY = 86_400_000
const journeyStart = (from: JourneyFrom, now: number) =>
  from === 'all'
    ? 0
    : from === 'year'
      ? new Date(new Date(now).getFullYear(), 0, 1).getTime()
      : now - (from === '3m' ? 90 : 30) * DAY
const SPEEDS = [1, 2, 4]

// Overlay control + animated playback of a user's journey through their stops.
const Journey = ({
  onActiveChange,
}: {
  onActiveChange: (userId: string | null) => void
}) => {
  const map = useMap()
  const { user } = useAuth()
  const { locationData, now } = useLocations()
  const [selectedUserId, setSelectedUserId] = useState('')
  const [playing, setPlaying] = useState(false)
  const [from, setFrom] = useState<JourneyFrom>('all')
  const [speed, setSpeed] = useState(1)

  // A journey needs at least two stops to draw a path.
  // Future (planned) entries are left out of the journey.
  const journeyUsers = locationData.filter(
    (u) => pastLocations(u.locations ?? [], now).length >= 2
  )

  const resolvedId =
    selectedUserId ||
    journeyUsers.find((u) => u.userId === user?.uid)?.userId ||
    journeyUsers[0]?.userId ||
    ''

  const selected = locationData.find((u) => u.userId === resolvedId)
  // Oldest -> newest; each stop's travelMode is how the user reached it.
  const allStops: JourneyStop[] = selected
    ? [...pastLocations(selected.locations, now)].reverse().map((l) => ({
        lat: l.latitude,
        lng: l.longitude,
        time: toDate(l.createdAt).getTime(),
        travelMode: l.travelMode,
      }))
    : []
  // From the chosen start: the trips since then, setting off from wherever
  // they were at that moment.
  const firstIn = allStops.findIndex((s) => s.time >= journeyStart(from, now))
  const stops = firstIn < 0 ? [] : allStops.slice(Math.max(0, firstIn - 1))

  // The playback effect reads the latest stops and speed without restarting
  // when they change (only `playing` starts and stops it).
  const getStops = useEffectEvent(() => stops)
  const getSpeed = useEffectEvent(() => speed)

  useEffect(() => {
    if (!playing) return
    const path = getStops()
    if (path.length < 2) return

    const legs = path.slice(0, -1).map((s, i) => {
      const from = L.latLng(s.lat, s.lng)
      const to = L.latLng(path[i + 1].lat, path[i + 1].lng)
      const mode = path[i + 1].travelMode
      const distKm = from.distanceTo(to) / 1000
      return {
        from,
        to,
        mode,
        isPlane: mode === 'plane',
        control: arcControl(from, to),
        duration: Math.min(4500, Math.max(1200, distKm * 1.2)),
      }
    })

    const trail: L.LatLng[] = [legs[0].from]
    // Colour comes from the `.journey-trail` CSS rule (theme accent) rather
    // than a fixed value — see globals.css.
    const polyline = L.polyline(trail, {
      className: 'journey-trail',
      weight: 3,
      opacity: 0.85,
    }).addTo(map)
    const marker = L.marker(legs[0].from, {
      icon: makeModeIcon(legs[0].mode),
      interactive: false,
      zIndexOffset: 1000,
    }).addTo(map)

    // Smoothly frame the current leg: zoom out for long hops, in for short
    // ones (kept modest via maxZoom so short legs aren't over-zoomed). Plane
    // legs include the arc peak so it stays in view.
    const frameLeg = (leg: (typeof legs)[number]) => {
      const pts: L.LatLngExpression[] = leg.isPlane
        ? [leg.from, leg.to, leg.control]
        : [leg.from, leg.to]
      map.flyToBounds(L.latLngBounds(pts), {
        padding: [90, 90],
        maxZoom: 5,
        duration: Math.max(0.3, 0.8 / getSpeed()),
      })
    }

    // Pause the marker/trail while the map is moving. Extending the polyline
    // mid-zoom makes it render out of place, so we only advance the animation
    // once the camera has settled. Framing only triggers a move at the start of
    // a leg, so no-op moves (bounds already in view) simply never pause.
    let paused = false
    const onMoveStart = () => {
      paused = true
    }
    const onMoveEnd = () => {
      paused = false
    }
    map.on('movestart', onMoveStart)
    map.on('moveend', onMoveEnd)

    let legIndex = 0
    let shownLeg = -1
    // How far along the current leg (0 to 1), and when it last moved: counted
    // up frame by frame, so the speed can change (and the map pause) mid-leg.
    let progress = 0
    let lastFrame: number | null = null
    let raf = 0
    let cancelled = false

    const step = (now: number) => {
      if (cancelled) return
      const leg = legs[legIndex]

      // Entering a new leg: snap to its start, frame it, and let the pause
      // engage before travelling.
      if (shownLeg !== legIndex) {
        marker.setIcon(makeModeIcon(leg.mode))
        marker.setLatLng(leg.from)
        shownLeg = legIndex
        progress = 0
        lastFrame = null
        frameLeg(leg)
        raf = requestAnimationFrame(step)
        return
      }

      if (paused) {
        lastFrame = null
        raf = requestAnimationFrame(step)
        return
      }

      progress = Math.min(
        1,
        progress + ((now - (lastFrame ?? now)) * getSpeed()) / leg.duration
      )
      lastFrame = now
      const t = progress
      const pos = leg.isPlane
        ? bezier(leg.from, leg.control, leg.to, t)
        : lerp(leg.from, leg.to, t)
      marker.setLatLng(pos)
      trail.push(pos)
      polyline.setLatLngs(trail)

      // Point the glyph along the travel direction (sampled on screen).
      const glyph = marker.getElement()?.querySelector('.journey-glyph')
      if (glyph instanceof HTMLElement) {
        const eps = 0.02
        const a = leg.isPlane
          ? bezier(leg.from, leg.control, leg.to, Math.max(0, t - eps))
          : lerp(leg.from, leg.to, Math.max(0, t - eps))
        const b = leg.isPlane
          ? bezier(leg.from, leg.control, leg.to, Math.min(1, t + eps))
          : lerp(leg.from, leg.to, Math.min(1, t + eps))
        const pa = map.latLngToContainerPoint(a)
        const pb = map.latLngToContainerPoint(b)
        orientGlyph(glyph, leg.mode, pb.x - pa.x, pb.y - pa.y)
      }
      if (t >= 1) {
        legIndex++
        if (legIndex >= legs.length) {
          setPlaying(false)
          onActiveChange(null)
          return
        }
      }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      map.off('movestart', onMoveStart)
      map.off('moveend', onMoveEnd)
      map.removeLayer(polyline)
      map.removeLayer(marker)
    }
    // Only (re)run when playback is toggled; stops are captured via the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing])

  if (journeyUsers.length === 0) return null

  const userLabel = (u: (typeof journeyUsers)[number]) => {
    if (u.userId === user?.uid) return 'You'
    return shortName(u.userName, u.customName) || 'Anonymous'
  }

  return (
    <div className="rounded-box bg-base-100/90 pointer-events-auto grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 p-1.5 shadow-md">
      <select
        className="select select-bordered select-xs sm:select-sm max-w-24 sm:max-w-40"
        aria-label="Whose journey"
        value={resolvedId}
        disabled={playing}
        onChange={(e) => setSelectedUserId(e.target.value)}
      >
        {journeyUsers.map((u) => (
          <option key={u.userId} value={u.userId}>
            {userLabel(u)}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="btn btn-neutral btn-xs sm:btn-sm"
        // Nothing to play: no trip since the chosen start.
        disabled={!playing && stops.length < 2}
        title={stops.length < 2 ? 'No trips in that time' : undefined}
        onClick={() => {
          if (playing) {
            setPlaying(false)
            onActiveChange(null)
          } else {
            setPlaying(true)
            onActiveChange(resolvedId)
          }
        }}
      >
        {playing ? '■ Stop' : '▶ Play'}
        <span className="hidden sm:inline"> journey</span>
      </button>
      <select
        className="select select-bordered select-xs sm:select-sm max-w-24 sm:max-w-40"
        aria-label="Play from"
        value={from}
        disabled={playing}
        onChange={(e) => setFrom(e.target.value as JourneyFrom)}
      >
        {JOURNEY_FROM.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="btn btn-xs sm:btn-sm tabular-nums"
        aria-label={`Speed: ${speed}×. Tap to change.`}
        onClick={() =>
          setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])
        }
      >
        {speed}×
      </button>
    </div>
  )
}

// Someone arriving somewhere: a step on the time bar.
type Change = {
  time: number
  userId: string
  who: string
  city: string
  // Where in the city, if they named it.
  spotName?: string
  mode?: TravelMode
  lat: number
  lng: number
}

// The time the map shows instead of now, and the change it was stepped to.
type View = { time: number; change?: Change }

// The time bar's slider positions, from the first entry to now.
const SLIDER_STEPS = 1000

// Under the map: drag back in time and every pin moves to where that person
// was then; the arrows step from one arrival to the next, and the map shows
// that trip (see FollowTimeBar).
const TimeBar = ({
  changes,
  now,
  view,
  onView,
}: {
  changes: Change[]
  now: number
  view: View | null
  onView: (view: View | null) => void
}) => {
  // Nothing to look back on yet.
  if (changes.length < 2) return null
  const first = changes[0].time
  const t = view?.time ?? now
  const previous = changes.findLast((c) => c.time < t)
  const next = changes.find((c) => c.time > t)
  const change = view?.change
  const dateText = view ? formatDate(new Date(view.time)) : 'Now'

  return (
    <div className="bg-base-200 text-base-content rounded-md px-3 py-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="btn btn-ghost btn-sm btn-square"
          aria-label="Previous arrival"
          disabled={!previous}
          onClick={() =>
            previous && onView({ time: previous.time, change: previous })
          }
        >
          ◀
        </button>
        <input
          type="range"
          className="range range-xs min-w-0 flex-1"
          aria-label="Time shown on the map"
          aria-valuetext={dateText}
          min={0}
          max={SLIDER_STEPS}
          value={Math.round(((t - first) / (now - first)) * SLIDER_STEPS)}
          onChange={(e) => {
            const step = Number(e.target.value)
            onView(
              step >= SLIDER_STEPS
                ? null
                : { time: first + (step / SLIDER_STEPS) * (now - first) }
            )
          }}
        />
        <button
          type="button"
          className="btn btn-ghost btn-sm btn-square"
          aria-label="Next arrival"
          disabled={!view}
          onClick={() =>
            onView(next ? { time: next.time, change: next } : null)
          }
        >
          ▶
        </button>
      </div>
      <div className="flex min-h-6 items-center justify-between gap-3 text-sm">
        <span aria-live="polite">
          <span className="font-semibold">{dateText}</span>
          {change ? (
            <>
              {' · '}
              {change.who} arrived{' '}
              {change.spotName
                ? `at ${change.spotName}, ${change.city}`
                : `in ${change.city}`}{' '}
              <TravelModeIcon mode={change.mode} />
            </>
          ) : (
            !view && (
              <span className="opacity-70">
                {' · drag back to see where everyone was'}
              </span>
            )
          )}
        </span>
        {view && (
          <button
            type="button"
            className="link shrink-0"
            onClick={() => onView(null)}
          >
            Back to now
          </button>
        )}
      </div>
    </div>
  )
}

// Where that person was before this arrival (the city, never an exact spot).
const cameFrom = (locationData: LocationData[], change: Change) => {
  const before = pastLocations(
    locationData.find((u) => u.userId === change.userId)?.locations ?? [],
    change.time - 1
  )[0]
  return before ? L.latLng(before.latitude, before.longitude) : null
}

// The map follows the time bar. Stepping to an arrival frames that trip: where
// the person came from and where they arrived. Dragging the slider waits for
// it to rest, then only moves the map when the latest arrival at that time is
// off screen. Everyone else stays wherever they are: with friends on several
// continents, fitting everyone would show the whole world and nothing else.
const FollowTimeBar = ({
  view,
  changes,
  moves,
}: {
  view: View | null
  changes: Change[]
  // Counts the time bar's changes (0 = not touched yet).
  moves: number
}) => {
  const map = useMap()
  const { locationData } = useLocations()
  const follow = useEffectEvent(() => {
    if (!view) return
    const change = view.change ?? changes.findLast((c) => c.time <= view.time)
    if (!change) return
    const to = L.latLng(change.lat, change.lng)
    if (!view.change && map.getBounds().pad(-0.1).contains(to)) return
    const from = cameFrom(locationData, change)
    if (from && !from.equals(to))
      map.flyToBounds(L.latLngBounds([from, to]), {
        // Room for the pins' height and the controls at the top.
        paddingTopLeft: [40, 80],
        paddingBottomRight: [40, 30],
        maxZoom: 8,
        duration: 0.6,
      })
    else map.flyTo(to, 6, { duration: 0.6 })
  })
  const stepped = !!view?.change
  useEffect(() => {
    if (!moves) return
    const timer = setTimeout(() => follow(), stepped ? 0 : 400)
    return () => clearTimeout(timer)
  }, [moves, stepped])
  return null
}

// The trip of the arrival the time bar was stepped to, as a line.
const TripLine = ({ change }: { change: Change }) => {
  const { locationData } = useLocations()
  const from = cameFrom(locationData, change)
  if (!from) return null
  return (
    <Polyline
      positions={[from, [change.lat, change.lng]]}
      pathOptions={{
        className: 'journey-trail',
        weight: 3,
        opacity: 0.85,
        dashArray: '6 8',
      }}
      interactive={false}
    />
  )
}

const Map = () => {
  const { user } = useAuth()
  const { isLoading, locationData, now, flySignal } = useLocations()
  // The user whose journey is currently animating (their static pin is hidden).
  const [playingUserId, setPlayingUserId] = useState<string | null>(null)
  // A stats record to draw instead of everyone's pins (see RecordOverlay).
  const showingRecord = useSearchParams().has('record')
  // A past time picked on the time bar. Logging a new entry (which bumps
  // flySignal) returns the map to now.
  const [picked, setPicked] = useState<(View & { signal: number }) | null>(null)
  const view = picked && picked.signal === flySignal ? picked : null
  // How many times the time bar was moved (see FollowTimeBar).
  const [moves, setMoves] = useState(0)

  // Every arrival so far, oldest first.
  const myId = user?.uid
  const changes = useMemo<Change[]>(
    () =>
      locationData
        .flatMap((u) =>
          (u.locations ?? []).map((l) => ({
            time: toDate(l.createdAt).getTime(),
            userId: u.userId,
            who:
              u.userId === myId
                ? 'You'
                : shortName(u.userName, u.customName) || 'Anonymous',
            city: l.city.trim(),
            spotName: l.spotName,
            mode: l.travelMode,
            lat: l.latitude,
            lng: l.longitude,
          }))
        )
        .filter((c) => c.time <= now)
        .sort((a, b) => a.time - b.time),
    [locationData, now, myId]
  )

  if (isLoading) {
    return (
      <div className="relative flex h-[500px] w-full items-center justify-center bg-gray-100">
        Loading map data...
      </div>
    )
  }

  const at = view?.time ?? now

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="relative h-[500px] w-full">
        <MapContainer
          center={[48.1486, 17.1077]} // Default center (Bratislava)
          zoom={4}
          scrollWheelZoom={true}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {showingRecord ? (
            <RecordOverlay />
          ) : (
            <>
              <UserMarkers hiddenUserId={playingUserId} at={at} past={!!view} />
              <FollowTimeBar view={view} changes={changes} moves={moves} />
              {view?.change && <TripLine change={view.change} />}
              {/* Top-right control stack — flexbox spacing so the gap is
                  consistent across screen sizes regardless of each control's
                  height. */}
              <div className="pointer-events-none absolute top-2 right-2 z-[1000] flex flex-col items-end gap-2">
                <Journey
                  onActiveChange={(id) => {
                    setPlayingUserId(id)
                    // A journey plays over the map as it is now.
                    if (id) setPicked(null)
                  }}
                />
                <LocationMarker at={at} past={!!view} />
              </div>
            </>
          )}
        </MapContainer>
      </div>
      {/* Outside the map, so dragging the slider doesn't drag the map. */}
      {!showingRecord && !playingUserId && (
        <TimeBar
          changes={changes}
          now={now}
          view={view}
          onView={(v) => {
            setPicked(v && { ...v, signal: flySignal })
            setMoves((n) => n + 1)
          }}
        />
      )}
    </div>
  )
}

export default Map
