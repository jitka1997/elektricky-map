import {
  adminDb,
  authenticate,
  unauthorized,
  withErrors,
} from '@/lib/server/admin'

// Električky Wrapped: each person's year as a story of slides.
//
// The slides are made outside the app from the year's entries and kept in the
// database (wrapped/<year> and wrapped/<year>/stories/<key>), not in the code:
// they are full of people's numbers. Only this route reads them, so the rules
// can keep the collection closed.
//
// wrapped/<year>:
//   open    false while only the people in `admins` may look
//   admins  user IDs who can open it early, and anyone's story
//   owners  user ID → the key of that person's story
//   people  [{ key, name }], in the order shown to an admin
//   announcedAt  when everyone was told (see ./announce), if they were
const YEAR = '2026'

const notYet = () => Response.json({ available: false })

async function getWrapped(request: Request) {
  if (!request.headers.get('authorization')) return unauthorized()
  const db = adminDb()
  // Read while the sign-in is being checked, not after: it saves a round trip.
  const reading = db.doc(`wrapped/${YEAR}`).get()
  // Nobody waits for it when the sign-in fails.
  reading.catch(() => {})
  const userId = await authenticate(request)
  if (!userId) return unauthorized()

  const config = (await reading).data()
  if (!config) return notYet()

  const admin = Array.isArray(config.admins) && config.admins.includes(userId)
  if (!config.open && !admin) return notYet()

  const people: { key: string; name: string }[] = Array.isArray(config.people)
    ? config.people
    : []
  const mine: string | null = config.owners?.[userId] ?? null
  const params = new URL(request.url).searchParams
  // Only an admin can ask for someone else's.
  const asked = admin ? params.get('as') : null
  const key =
    asked && people.some((p) => p.key === asked)
      ? asked
      : (mine ?? (admin ? people[0]?.key : null))
  if (!key) return notYet()

  // "Is there one for me?", without sending the slides.
  if (params.has('check')) return Response.json({ available: true })

  const story = (await db.doc(`wrapped/${YEAR}/stories/${key}`).get()).data()
  if (!story) return notYet()

  return Response.json(
    {
      available: true,
      year: YEAR,
      key,
      name: story.name,
      slides: story.slides,
      defs: story.defs ?? '',
      card: story.card ?? null,
      // An admin gets the list, to look at each person's, and where the
      // release stands.
      people: admin ? people : undefined,
      release: admin
        ? {
            open: config.open === true,
            announcedAt: config.announcedAt?.toDate?.().toISOString() ?? null,
          }
        : undefined,
    },
    { headers: { 'cache-control': 'private, no-store' } }
  )
}

export const GET = withErrors(getWrapped)
