<p align="center">
  <img src="public/tram-512.png" alt="Električky tram logo" width="120" />
</p>

<h1 align="center">Električky Map</h1>

<p align="center">
  A private map for five friends who live in different cities and never stay put.
</p>

---

We're five friends who call ourselves **Električky** (the trams). We live in different cities and move around a lot, so "where are you right now?" was the most common question in our group chat. This app answers it: each of us logs the city we're in, and everyone sees everyone on one map.

It's invite-only. Only the five of us can sign in.

## Screenshots

Taken in a demo project with invented people and trips, never with our real data.

|                                               Map                                                |                                      A journey playing                                      |
| :----------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------: |
| <img src="docs/screenshots/map.png" alt="Everyone on the map, each in their city" width="420" /> |  <img src="docs/screenshots/journey.png" alt="A journey playing on the map" width="420" />  |
|                                            **Stats**                                             |                                       **On a phone**                                        |
|            <img src="docs/screenshots/stats.png" alt="The Stats page" width="420" />             | <img src="docs/screenshots/mobile-home.png" alt="The home screen on a phone" width="210" /> |

## About this project

A small product with real users: my friends and I have used it regularly since May 2025. I designed it and built it myself. The main technical pieces:

- **Sign-in with an allowlist**: Google sign-in through Firebase Auth. Firestore security rules let in only the emails on an allowlist, and the API routes check who is calling before they do anything.
- **Firestore data model**: a document per person with their entries in a subcollection, read through live listeners so every device updates by itself, and cached on the device for offline use.
- **Map and journey animation**: Leaflet with photo pins that fan out when people share a city, a time bar for looking back, and anyone's travels replayed as an animated trip.
- **Push notifications**: Web Push sent from Next.js API routes and shown by a hand-written service worker, with an hourly GitHub Action for reminders in each person's own time zone.
- **Nightly encrypted backups**: a GitHub Action exports the data, encrypts it and keeps it for 90 days. The restore script saves an undo file before it writes anything.

I wrote the first version by hand in spring 2025 (Google sign-in, Firestore, the map with everyone's pins, and History); everything added since June 2026 I've built with Claude Code, where I decide what to build and how it should behave and test each change, and Claude writes most of the code.

## What it does

- **Map**: everyone's latest city as a pin with their photo and the local time there. Friends in the same city are spread around it so no one hides behind someone else. A time bar takes the whole map back to any day.
- **Log where you are**: search for a city or let your location find it, pick how you got there (🚆 🚌 ✈️ 🚢 🚗 🚲 🚶, or ❓ for anything else), and post it. It's logged for now by default, or for any date and time, so you can add a past trip or plan an upcoming one. When you use your location, you can also put your pin on your exact spot instead of the city centre, just for that entry. And you can say where in the city you are (school, home, a café) and choose its exact spot on a map: spots you've named come back as one-tap picks with their pin, so everyday moves inside one city can be logged too.
- **Journeys**: play back anyone's travels as an animated trip across the map, with the travel mode for each leg.
- **Plans**: everyone's upcoming trips, who will be there when they arrive, and a timeline of who is where in the weeks ahead.
- **History**: every past entry for each of us. You can edit, add or delete your own.
- **Stats**: where you spent your time, how you travel, your favourite spots, your records (each one can be drawn on the map), and who you spend the most time with, down to when and where you were in the same city.
- **Notifications**: your phone tells you when another Električka rolls into the city you're in, or plans a trip there. If you haven't logged anything for a while, it asks in the evening whether you're still in the same city.
- **Wrapped**: at the end of the year, each of us gets our year as a story of slides, with music the browser plays itself and a card to share.
- **Profile**: choose the name and photo the others see, set your notifications and reminders, and download a backup of everyone's data.
- **Works like an app**: add it to your phone's home screen. It opens without a connection, and an entry logged offline is saved once you're back online. Light and dark themes follow your phone, or switch them yourself.

## How we use it

1. Open the site and sign in with Google.
2. On your phone, add it to the home screen (Share → _Add to Home Screen_ on iPhone; menu → _Install app_ on Android).
3. When you arrive somewhere new, open the app, search for the city, pick how you travelled and tap **Update Location**.

## Built with

- [Next.js](https://nextjs.org) (App Router), React and TypeScript, hosted on [Vercel](https://vercel.com)
- [Firebase](https://firebase.google.com): Google sign-in and Firestore, with the Admin SDK in the API routes
- [Leaflet](https://leafletjs.com) and [react-leaflet](https://react-leaflet.js.org) with [OpenStreetMap](https://www.openstreetmap.org) tiles
- City search by [ChibiGeo](https://chibigeo.com), a hosted [Photon](https://github.com/komoot/photon) geocoder on OpenStreetMap data, reached through the app's own API route
- [web-push](https://github.com/web-push-libs/web-push) for notifications, and a service worker ([`public/sw.js`](public/sw.js)) for those and for offline use
- GitHub Actions for the [hourly reminders](.github/workflows/reminders.yml) and the [nightly backup](.github/workflows/backup.yml)
- [Tailwind CSS](https://tailwindcss.com) and [daisyUI](https://daisyui.com) (caramellatte and luxury themes)

## Running it locally

You need Node.js 24 and a Firebase project. Use a separate dev project, not the real one.

1. Install dependencies with `npm install`.

2. Create `.env.local`. The Firebase web config is enough to open the map; the rest turns on city search, notifications and reminders.

   ```bash
   # Firebase console → Project settings → Your apps
   NEXT_PUBLIC_FIREBASE_API_KEY=...
   NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
   NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
   NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
   NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
   NEXT_PUBLIC_FIREBASE_APP_ID=...
   # For the API routes: a service account key as one line of JSON
   FIREBASE_SERVICE_ACCOUNT=...
   # City search: a ChibiGeo API key
   CHIBIGEO_API_KEY=...
   # Notifications: npx web-push generate-vapid-keys, and a mailto: address
   NEXT_PUBLIC_VAPID_PUBLIC_KEY=...
   VAPID_PRIVATE_KEY=...
   VAPID_SUBJECT=...
   # Reminders: the secret the hourly GitHub Action sends
   CRON_SECRET=...
   ```

3. Start the dev server with `npm run dev` and open [localhost:3000](http://localhost:3000).

Other scripts: `npm run build`, `npm run lint` and `npm run typecheck`. A pre-commit hook formats and lints staged files, and a pre-push hook runs the type check and lint.

For screenshots, [`scripts/seed-demo.mjs`](scripts/seed-demo.mjs) fills an empty Firebase project with five invented people and their trips. The instructions are at the top of the file.

### Who can sign in

Access is controlled by Firestore security rules, which live in the Firebase console. They only allow users whose email is listed in the `config/allowlist` document. To invite someone, add their Google email there.

## Data and backups

Each person is a document in `users`, and each logged city is a document in that person's `locations` subcollection. Phones with notifications on are kept in a `devices` subcollection, and the Wrapped stories in `wrapped`.

The data represents hours of our lives, so it's backed up two ways:

- **Nightly**: a [GitHub Action](.github/workflows/backup.yml) exports every person and their entries every night. It encrypts the export with a passphrase and keeps it as a downloadable artifact for 90 days. The repo is public, so the backups are never committed.
- **On demand**: the _Download backup_ button on the Profile page.

Devices and Wrapped stories are left out of the backups: phones register again by themselves, and the stories can be made again from the entries.

To restore a backup, use [`scripts/restore-firestore.mjs`](scripts/restore-firestore.mjs). The instructions are at the top of the file. Every restore first saves what it's about to overwrite, so you can undo it exactly.

---

<p align="center">Made with love for the Električky 🚊</p>
