'use client'
import { usePathname } from 'next/navigation'
import React, { ReactNode, useEffect, useState } from 'react'

import Container from '@/components/Container'
import NavBar from '@/components/NavBar'
import NotificationPrompt from '@/components/NotificationPrompt'
import { useOnline } from '@/components/Toasts'
import { useAuth } from '@/lib/AuthContext'
import { wrappedAvailable } from '@/lib/wrapped'

// How long the sign-in check may take before the spinner gets company.
const SLOW_AFTER_MS = 8000

// The spinner while the sign-in check runs. That check can hang for good (a
// phone's storage sometimes stops answering after a reload), so after a while
// it says so and offers a way out instead of spinning forever.
const Waiting = () => {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className="bg-base-100 flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <span className="loading loading-spinner loading-lg" />
      {slow && (
        <>
          <p className="max-w-xs">This is taking longer than usual.</p>
          <button
            type="button"
            className="btn btn-neutral"
            onClick={() => location.reload()}
          >
            Try again
          </button>
          <p className="text-base-content/70 max-w-xs text-sm">
            If it stays like this, close the app completely and open it again.
          </p>
        </>
      )}
    </div>
  )
}

const PageWrapper = ({ children }: { children: ReactNode }) => {
  const pathname = usePathname()
  const isLoginPage = pathname === '/login'
  const { user, authorized, loading, logout } = useAuth()
  const online = useOnline()

  // Asks about Wrapped as soon as the app opens, so the answer is there by
  // the time anyone reaches the Profile page.
  useEffect(() => {
    if (user && authorized) void wrappedAvailable()
  }, [user, authorized])

  // Wait for auth (and, for a signed-in user, the allowlist check) to resolve
  // before rendering the app shell — otherwise it flashes before the gate.
  if (loading || (user && authorized === null)) return <Waiting />

  // Signed in but not on the invite allowlist — block the whole app.
  if (user && authorized === false) {
    return (
      <div className="bg-base-100 flex min-h-screen flex-col items-center justify-center p-6">
        <div className="card bg-base-200 max-w-md shadow-md">
          <div className="card-body items-center text-center">
            <h1 className="card-title text-2xl">
              You&apos;re not on the guest list 👋
            </h1>
            <p className="text-base-content/70">
              This app is invite-only. Ask the owner to add{' '}
              <span className="font-semibold break-all">{user.email}</span> to
              get access.
            </p>
            <button onClick={() => logout()} className="btn btn-neutral mt-2">
              Sign out
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Wrapped is a full-screen story of its own: no bar, no footer around it.
  if (pathname === '/wrapped') return <>{children}</>

  return (
    <div className="bg-base-100 m-0 flex min-h-screen flex-col">
      {!isLoginPage && (
        <header className="relative z-30">
          <NavBar classname="border-b-2 h-[60px]" />
        </header>
      )}

      <main className={`relative z-0 ${!isLoginPage ? 'mt-[60px]' : ''} grow`}>
        {!online && (
          <p className="bg-base-300 px-4 py-1 text-center text-xs">
            Offline: you see what this phone has saved. What you add uploads
            once you&apos;re back online.
          </p>
        )}
        <div className="flex flex-col gap-8 py-8">{children}</div>
      </main>
      {/* Signed-in users only: it needs to know who to save the device for. */}
      {user && !isLoginPage && <NotificationPrompt />}
      <footer>
        <Container className="py-4 text-center">
          <p className="flex flex-col justify-center text-sm text-gray-500">
            <a
              href="https://www.flaticon.com/free-icons/tram"
              title="tram icons"
            >
              Tram icon created by Freepik - Flaticon
            </a>
            &copy; {new Date().getFullYear()} Made with love
          </p>
        </Container>
      </footer>
    </div>
  )
}

export default PageWrapper
