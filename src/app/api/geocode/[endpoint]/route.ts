import { authenticate, unauthorized, withErrors } from '@/lib/server/admin'

// City search for signed-in users, passed on to ChibiGeo: a hosted Photon
// with the same API, so src/lib/utils.ts reads its answers as before. The
// free public Photon (photon.komoot.io) started refusing connections in
// December 2026. Going through here keeps the API key off people's phones.
const CHIBIGEO_BASE = 'https://app.chibigeo.com/v1/photon'

// "api" is the search as you type, "reverse" the places around a position.
const ENDPOINTS = new Set(['api', 'reverse'])
// Only what src/lib/utils.ts sends.
const PARAMS = new Set([
  'q',
  'limit',
  'lat',
  'lon',
  'lang',
  'radius',
  'osm_tag',
])

// A little under the browser's own wait (utils.ts TIMEOUT_MS), so a slow
// answer comes back as an error from here instead of a cut connection.
const TIMEOUT_MS = 20_000

export const GET = async (
  request: Request,
  ctx: { params: Promise<{ endpoint: string }> }
) =>
  withErrors(async () => {
    const { endpoint } = await ctx.params
    if (!ENDPOINTS.has(endpoint))
      return Response.json({ error: 'Not found.' }, { status: 404 })
    if (!(await authenticate(request))) return unauthorized()

    const key = process.env.CHIBIGEO_API_KEY
    if (!key) throw new Error('CHIBIGEO_API_KEY is not set')

    const params = new URLSearchParams()
    for (const [name, value] of new URL(request.url).searchParams)
      if (PARAMS.has(name)) params.append(name, value)

    let response: Response
    try {
      response = await fetch(`${CHIBIGEO_BASE}/${endpoint}?${params}`, {
        headers: { 'x-api-key': key },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch (error) {
      // Too slow (504) or no connection at all (502): "busy", try again.
      const timedOut = error instanceof Error && error.name === 'TimeoutError'
      console.warn(`ChibiGeo ${endpoint} unreachable:`, error)
      return Response.json(
        { error: 'City search is not answering.' },
        { status: timedOut ? 504 : 502 }
      )
    }
    if (!response.ok) {
      // Their message helps in the Vercel logs, but it's not for the app.
      console.warn(
        `ChibiGeo ${endpoint} answered ${response.status}:`,
        (await response.text()).slice(0, 300)
      )
      // Too many requests: tell the app how long to wait. Anything else
      // (their server failing, or our key refused: see the log) means search
      // is down, never "you're not signed in".
      const retryAfter = response.headers.get('retry-after')
      return Response.json(
        { error: `City search failed: ${response.status}` },
        {
          status: response.status === 429 ? 429 : 502,
          headers: retryAfter ? { 'retry-after': retryAfter } : undefined,
        }
      )
    }
    return Response.json(await response.json())
  })(request)
