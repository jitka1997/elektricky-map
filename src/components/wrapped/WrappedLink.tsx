'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { wrappedAvailable, wrappedKnown } from '@/lib/wrapped'

/**
 * The way in to Električky Wrapped. Shows only once the server says there is
 * one for you: before it opens to everyone, that is just an admin.
 */
const WrappedLink = () => {
  // Starts from what the device remembers, so it doesn't pop in late.
  const [available, setAvailable] = useState(wrappedKnown)

  useEffect(() => {
    let gone = false
    void wrappedAvailable().then((yes) => {
      if (!gone) setAvailable(yes)
    })
    return () => {
      gone = true
    }
  }, [])

  if (!available) return null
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
