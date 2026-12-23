import { authenticate, unauthorized, withErrors } from '@/lib/server/admin'
import { sendDueArrivals } from '@/lib/server/arrivals'

/**
 * Called by the app when anyone opens it: sends the arrival notifications of
 * planned entries whose time has come (see sendDueArrivals). The hourly job
 * does the same, but it often skips hours.
 */
async function notifyDue(request: Request) {
  const userId = await authenticate(request)
  if (!userId) return unauthorized()
  return Response.json({ announced: await sendDueArrivals() })
}

export const POST = withErrors(notifyDue)
