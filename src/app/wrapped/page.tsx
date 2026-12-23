'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'

import WrappedPlayer from '@/components/wrapped/WrappedPlayer'
import { useAuth } from '@/lib/AuthContext'
import { fetchWrapped, type WrappedStory } from '@/lib/wrapped'

type State =
  | { step: 'loading' }
  | { step: 'none' }
  | { step: 'error'; message: string }
  // An admin's list of people, to open each person's story.
  | { step: 'pick'; people: { key: string; name: string }[] }
  | { step: 'play'; story: WrappedStory }

/**
 * Električky Wrapped: your year as a story, full screen over the app. The
 * slides come from /api/wrapped, which decides who may see what.
 */
const WrappedPage = () => {
  const { user, loading } = useAuth()
  const router = useRouter()
  const [state, setState] = useState<State>({ step: 'loading' })
  // For an admin: everyone, kept while a story plays to come back to.
  const [people, setPeople] = useState<{ key: string; name: string }[] | null>(
    null
  )

  useEffect(() => {
    if (!loading && !user) router.push('/login')
  }, [loading, user, router])

  const open = useCallback(async (as?: string) => {
    setState({ step: 'loading' })
    try {
      const story = await fetchWrapped(as)
      if (!story) return setState({ step: 'none' })
      if (story.people) setPeople(story.people)
      // An admin starts at the list; everyone else at their own cover.
      if (story.people && !as) setState({ step: 'pick', people: story.people })
      else setState({ step: 'play', story })
    } catch (error) {
      setState({
        step: 'error',
        message:
          error instanceof Error ? error.message : 'Something went wrong.',
      })
    }
  }, [])

  useEffect(() => {
    // Loading the story is this page's first step, once we know who you are.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (user) void open()
  }, [user, open])

  const leave = useCallback(() => router.push('/'), [router])
  const closeStory = useCallback(() => {
    if (people) setState({ step: 'pick', people })
    else leave()
  }, [people, leave])

  if (state.step === 'play')
    return <WrappedPlayer story={state.story} onClose={closeStory} />

  return (
    <div className="wr-stage">
      {state.step === 'loading' && (
        <div
          className="wr-screen wr-screen-center"
          style={{ alignItems: 'center' }}
        >
          <div className="wr-spinner" role="status" aria-label="Loading" />
        </div>
      )}

      {state.step === 'none' && (
        <div className="wr-screen wr-screen-center">
          <div>
            <p className="wr-small">Električky</p>
            <h1 className="wr-title">
              Wrapped <span>2026</span>
            </h1>
          </div>
          <p className="wr-lead">
            It isn&apos;t here yet. Come back in a little while.
          </p>
          <button type="button" className="wr-button" onClick={leave}>
            Back to the map
          </button>
        </div>
      )}

      {state.step === 'error' && (
        <div className="wr-screen wr-screen-center">
          <div>
            <p className="wr-small">Električky</p>
            <h1 className="wr-title">
              Wrapped <span>2026</span>
            </h1>
          </div>
          <p className="wr-lead">{state.message}</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="wr-button"
              onClick={() => void open()}
            >
              Try again
            </button>
            <button type="button" className="wr-button" onClick={leave}>
              Back to the map
            </button>
          </div>
        </div>
      )}

      {state.step === 'pick' && (
        <div className="wr-screen">
          <div>
            <p className="wr-small">Električky</p>
            <h1 className="wr-title">
              Wrapped <span>2026</span>
            </h1>
          </div>
          <p className="wr-lead">
            Only you see this list. Everyone else opens straight into their own
            story.
          </p>
          <nav aria-label="People">
            <p className="wr-label">View as</p>
            <ul className="wr-people">
              {state.people.map((person) => (
                <li key={person.key}>
                  <button
                    type="button"
                    className="wr-who"
                    onClick={() => void open(person.key)}
                  >
                    {person.name}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <button type="button" className="wr-button" onClick={leave}>
            Back to the map
          </button>
        </div>
      )}
    </div>
  )
}

export default WrappedPage
