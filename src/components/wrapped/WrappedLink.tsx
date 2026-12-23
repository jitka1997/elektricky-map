'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { auth } from '@/lib/firebase'
import { wrappedAvailable, wrappedKnown } from '@/lib/wrapped'

// On the home screen the card can be put away: remembered per person, on
// this device. The one on the Profile page always stays.
const hiddenKey = () => `wrapped-2026-home-hidden:${auth.currentUser?.uid}`
const wasHidden = () => {
  try {
    return localStorage.getItem(hiddenKey()) === '1'
  } catch {
    return false
  }
}

/**
 * The way in to Električky Wrapped. Shows only once the server says there is
 * one for you: before it opens to everyone, that is just an admin. `home` is
 * the smaller one above the map, which goes away once opened or closed.
 */
const WrappedLink = ({ home = false }: { home?: boolean }) => {
  // Starts from what the device remembers, so it doesn't pop in late.
  const [available, setAvailable] = useState(wrappedKnown)
  const [hidden, setHidden] = useState(() => home && wasHidden())

  useEffect(() => {
    let gone = false
    void wrappedAvailable().then((yes) => {
      if (!gone) setAvailable(yes)
    })
    return () => {
      gone = true
    }
  }, [])

  if (!available || hidden) return null

  if (home) {
    const hide = () => {
      setHidden(true)
      try {
        localStorage.setItem(hiddenKey(), '1')
      } catch {
        // No storage (private mode): it is back next time.
      }
    }
    return (
      <section className="card bg-neutral text-neutral-content mb-4 shadow-md">
        <div className="card-body flex-row items-center gap-3 p-4">
          <div className="grow">
            <h2 className="font-bold">Električky Wrapped 2026 🎁</h2>
            <p className="text-sm opacity-80">
              Your year as an Električka is ready.
            </p>
          </div>
          <Link
            href="/wrapped"
            className="btn btn-primary btn-sm"
            onClick={hide}
          >
            Open
          </Link>
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-circle"
            aria-label="Hide"
            onClick={hide}
          >
            ✕
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="card bg-neutral text-neutral-content shadow-md">
      <div className="card-body gap-3">
        <h2 className="card-title">Električky Wrapped 2026</h2>
        <p>Your year as an Električka, in a few slides.</p>
        <div className="card-actions">
          <Link href="/wrapped" className="btn btn-primary">
            Open your Wrapped
          </Link>
        </div>
      </div>
    </section>
  )
}

export default WrappedLink
