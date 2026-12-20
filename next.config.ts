import type { NextConfig } from 'next'

// Names the build, the same in its answers (the x-version header) and its
// scripts, so the service worker can tell an open page that a newer version
// is out (see public/sw.js and ServiceWorkerRegister). The config loads again
// in every build worker, which inherit it.
process.env.BUILD_VERSION ??= Date.now().toString(36)
const version = process.env.BUILD_VERSION

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_VERSION: version },
  headers: async () => [
    { source: '/:path*', headers: [{ key: 'x-version', value: version }] },
  ],
  experimental: {
    // Every page is a static shell that gets its data from Firestore in the
    // browser, so a page Next.js has prefetched only goes out of date with a
    // new deploy. Keep it for a day instead of 5 minutes: switching pages then
    // never waits on the network, even on a bad connection.
    staleTimes: { static: 24 * 60 * 60 },
  },
}

export default nextConfig
