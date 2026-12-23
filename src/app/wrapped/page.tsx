'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'

import WrappedPlayer from '@/components/wrapped/WrappedPlayer'
import { useAuth } from '@/lib/AuthContext'
import { announceWrapped, fetchWrapped, type WrappedStory } from '@/lib/wrapped'

type State =
  | { step: 'loading' }
  | { step: 'none' }
  | { step: 'error'; message: string }
  // An admin's list of people, to open each person's story.
  | { step: 'pick'; people: { key: string; name: string }[] }
  | { step: 'play'; story: WrappedStory }

type Release = NonNullable<WrappedStory['release']>

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

/**
 * For an admin, under the list of people: sends the "your Wrapped is ready"
 * notification, to themselves as a test or to everyone (once it is open).
 */
const Announce = ({ release }: { release: Release }) => {
  const [sentAt, setSentAt] = useState(release.announcedAt)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const send = async (test: boolean) => {
    setBusy(true)
    setAsking(false)
    setNote(null)
    try {
      const sent = await announceWrapped({ test, again: !test && !!sentAt })
      const devices = `${sent} ${sent === 1 ? 'device' : 'devices'}`
      if (test)
        setNote(
          sent
            ? `Test sent to ${devices} of yours.`
            : 'Nothing sent: none of your devices has notifications on.'
        )
      else {
        setSentAt(new Date().toISOString())
        setNote(`Sent to ${devices}.`)
      }
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Something went wrong.')
    }
    setBusy(false)
  }

  return (
    <section aria-label="Tell everyone" className="wr-announce">
      <p className="wr-label">Tell everyone</p>
      <p className="wr-note">
        {release.open
          ? 'Wrapped is open to everyone.'
          : 'Wrapped is still closed: only you can open it. The notification to everyone works once it is open.'}{' '}
        {sentAt && `Everyone was told on ${when(sentAt)}.`}
      </p>
      <button
        type="button"
        className="wr-button"
        disabled={busy}
        onClick={() => void send(true)}
      >
        Send a test to me
      </button>
      {asking ? (
        <div className="wr-confirm">
          <p className="wr-note">
            Everyone with notifications on gets it now
            {sentAt ? ', again' : ''}. Sure?
          </p>
          <button
            type="button"
            className="wr-button wr-button-gold"
            disabled={busy}
            onClick={() => void send(false)}
          >
            Yes, send it
          </button>
          <button
            type="button"
            className="wr-button"
            onClick={() => setAsking(false)}
          >
            Not now
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="wr-button"
          disabled={busy || !release.open}
          onClick={() => setAsking(true)}
        >
          {sentAt ? 'Send to everyone again' : 'Send to everyone'}
        </button>
      )}
      {note && (
        <p className="wr-note" role="status">
          {note}
        </p>
      )}
    </section>
  )
}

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
  const [release, setRelease] = useState<Release | null>(null)

  useEffect(() => {
    if (!loading && !user) router.push('/login')
  }, [loading, user, router])

  const open = useCallback(async (as?: string) => {
    setState({ step: 'loading' })
    try {
      const story = await fetchWrapped(as)
      if (!story) return setState({ step: 'none' })
      if (story.people) setPeople(story.people)
      if (story.release) setRelease(story.release)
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
          {release && <Announce release={release} />}
          <button type="button" className="wr-button" onClick={leave}>
            Back to the map
          </button>
        </div>
      )}
    </div>
  )
}

export default WrappedPage
