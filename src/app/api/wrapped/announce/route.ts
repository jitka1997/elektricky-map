import { FieldValue } from 'firebase-admin/firestore'

import {
  adminDb,
  authenticate,
  unauthorized,
  withErrors,
} from '@/lib/server/admin'
import { sendToUsers } from '@/lib/server/push'

// Tells everyone their Wrapped is ready, with a notification that opens the
// app on their story. Only an admin of wrapped/<year> can send it (see
// /api/wrapped), from the list they see on the Wrapped page.
//
// Body: { test?: boolean, again?: boolean }
//   test   only to the admin's own devices, to see how it looks
//   again  send to everyone although it was sent before
const YEAR = '2026'

const MESSAGE = {
  title: `Električky Wrapped ${YEAR} 🎁`,
  body: 'Your year as an Električka is ready. Tap to open it, and turn your sound on.',
  url: '/wrapped',
  tag: `wrapped-${YEAR}`,
}
// A phone that is off for the holidays still gets it when it comes back.
const KEEP_SECONDS = 3 * 24 * 60 * 60

const refuse = (error: string, status: number) =>
  Response.json({ error }, { status })

async function announce(request: Request) {
  const userId = await authenticate(request)
  if (!userId) return unauthorized()

  const ref = adminDb().doc(`wrapped/${YEAR}`)
  const config = (await ref.get()).data()
  const admin = Array.isArray(config?.admins) && config.admins.includes(userId)
  if (!config || !admin) return refuse('Only an admin can send this.', 403)

  const { test = false, again = false } = (await request
    .json()
    .catch(() => ({}))) as { test?: boolean; again?: boolean }

  if (test) {
    const sent = await sendToUsers([userId], MESSAGE, 60 * 60)
    return Response.json({ sent })
  }

  // A notification about a story nobody can open yet would only confuse.
  if (!config.open)
    return refuse('Wrapped is still closed. Open it to everyone first.', 409)
  if (config.announcedAt && !again)
    return refuse('It was already sent to everyone.', 409)

  const sent = await sendToUsers(
    Object.keys(config.owners ?? {}),
    MESSAGE,
    KEEP_SECONDS
  )
  await ref.update({ announcedAt: FieldValue.serverTimestamp() })
  return Response.json({ sent })
}

export const POST = withErrors(announce)
