// Fills an EMPTY Firebase project with five invented people and their trips,
// so the README screenshots never show anyone real. Everything here is made
// up: the names, the pictures (a letter on a coloured circle) and who went
// where. No emails, no photos.
//
// It only runs in a project where you are the only person: it refuses when it
// finds anyone else's account, so it can't touch the real database or one
// with test accounts in it.
//
// 1. Make a new Firebase project just for this (Google sign-in, Firestore,
//    the same security rules, your email in config/allowlist), point
//    .env.local at it and sign in to the app once.
// 2. Dry run (shows the target project and what it would write):
//      FIREBASE_SERVICE_ACCOUNT="$(cat ~/keys/demo-key.json)" node scripts/seed-demo.mjs
// 3. Write:
//      ... node scripts/seed-demo.mjs --write --project=<id>
//
// Your own account becomes the first invented person (a chosen name and
// picture, like on the Profile page), the other four are added as demo-…
// users. Dates count back from today, so running it again later freshens
// them; the same documents are overwritten, nothing piles up.
import { cert, initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'

const DAY = 24 * 60 * 60 * 1000

// [city, country, country code, latitude, longitude]
const CITIES = {
  ljubljana: ['Ljubljana', 'Slovenia', 'SI', 46.0569, 14.5058],
  trieste: ['Trieste', 'Italy', 'IT', 45.6495, 13.7768],
  zagreb: ['Zagreb', 'Croatia', 'HR', 45.815, 15.9819],
  bologna: ['Bologna', 'Italy', 'IT', 44.4949, 11.3426],
  porto: ['Porto', 'Portugal', 'PT', 41.1579, -8.6291],
  lisbon: ['Lisbon', 'Portugal', 'PT', 38.7223, -9.1393],
  nantes: ['Nantes', 'France', 'FR', 47.2184, -1.5536],
  edinburgh: ['Edinburgh', 'United Kingdom', 'GB', 55.9533, -3.1883],
  klaipeda: ['Klaipėda', 'Lithuania', 'LT', 55.7033, 21.1443],
  krakow: ['Kraków', 'Poland', 'PL', 50.0647, 19.945],
  hamburg: ['Hamburg', 'Germany', 'DE', 53.5511, 9.9937],
  copenhagen: ['Copenhagen', 'Denmark', 'DK', 55.6761, 12.5683],
  utrecht: ['Utrecht', 'Netherlands', 'NL', 52.0907, 5.1214],
  ghent: ['Ghent', 'Belgium', 'BE', 51.0543, 3.7174],
  tallinn: ['Tallinn', 'Estonia', 'EE', 59.437, 24.7536],
  helsinki: ['Helsinki', 'Finland', 'FI', 60.1699, 24.9384],
  tartu: ['Tartu', 'Estonia', 'EE', 58.3776, 26.729],
  reykjavik: ['Reykjavík', 'Iceland', 'IS', 64.1466, -21.9426],
}

// Each trip: [days ago, city, how they got there]. Below zero is a plan.
// Some stays overlap on purpose, so Stats has time together to show, and two
// people are in Utrecht right now, so the map shows pins sharing a city.
const PEOPLE = [
  {
    name: 'Juno',
    color: '#e07a5f',
    trips: [
      [420, 'ljubljana', 'train'],
      [365, 'trieste', 'train'],
      [362, 'ljubljana', 'train'],
      [300, 'zagreb', 'bus'],
      [296, 'ljubljana', 'bus'],
      [240, 'porto', 'plane'],
      [233, 'ljubljana', 'plane'],
      [170, 'bologna', 'train'],
      [166, 'ljubljana', 'train'],
      [116, 'klaipeda', 'plane'],
      [110, 'ljubljana', 'plane'],
      [60, 'reykjavik', 'plane'],
      [52, 'ljubljana', 'plane'],
      [9, 'utrecht', 'train'],
      [-12, 'ljubljana', 'train'],
    ],
  },
  {
    name: 'Otis',
    color: '#3d85c6',
    trips: [
      [410, 'porto', 'train'],
      [330, 'lisbon', 'train'],
      [326, 'porto', 'train'],
      [200, 'nantes', 'plane'],
      [195, 'porto', 'plane'],
      [140, 'edinburgh', 'plane'],
      [133, 'porto', 'plane'],
      [75, 'lisbon', 'car'],
      [72, 'porto', 'car'],
      [30, 'ghent', 'plane'],
      [26, 'utrecht', 'train'],
      [20, 'porto', 'plane'],
      [-20, 'tallinn', 'plane'],
    ],
  },
  {
    name: 'Wren',
    color: '#81b29a',
    trips: [
      [400, 'klaipeda', 'train'],
      [350, 'krakow', 'train'],
      [345, 'klaipeda', 'train'],
      [276, 'tallinn', 'bus'],
      [270, 'klaipeda', 'plane'],
      [180, 'hamburg', 'train'],
      [176, 'copenhagen', 'train'],
      [171, 'klaipeda', 'ship'],
      [90, 'helsinki', 'ship'],
      [84, 'tallinn', 'ship'],
      [80, 'klaipeda', 'plane'],
      [15, 'krakow', 'train'],
      [3, 'klaipeda', 'train'],
    ],
  },
  {
    name: 'Basil',
    color: '#8e6bbf',
    trips: [
      [390, 'utrecht', 'train'],
      [310, 'ghent', 'train'],
      [306, 'utrecht', 'train'],
      [250, 'hamburg', 'train'],
      [246, 'utrecht', 'train'],
      [150, 'nantes', 'car'],
      [143, 'utrecht', 'car'],
      [100, 'edinburgh', 'plane'],
      [94, 'utrecht', 'plane'],
      [40, 'ghent', 'bike'],
      [37, 'utrecht', 'bike'],
    ],
  },
  {
    name: 'Marlo',
    color: '#d9a441',
    trips: [
      [380, 'tallinn', 'train'],
      [320, 'helsinki', 'ship'],
      [317, 'tallinn', 'ship'],
      [210, 'tartu', 'bus'],
      [206, 'tallinn', 'bus'],
      [130, 'copenhagen', 'plane'],
      [125, 'tallinn', 'plane'],
      [45, 'helsinki', 'ship'],
      [43, 'tallinn', 'ship'],
      [5, 'tartu', 'car'],
      [-6, 'tallinn', 'car'],
    ],
  },
]

// The picture: the first letter on a coloured circle, saved the way a chosen
// profile photo is (a data URL in customPhoto).
const avatar = ({ name, color }) =>
  'data:image/svg+xml;base64,' +
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96">` +
      `<rect width="96" height="96" fill="${color}"/>` +
      `<text x="48" y="64" font-family="sans-serif" font-size="48" font-weight="bold" text-anchor="middle" fill="#fff">${name[0]}</text></svg>`
  ).toString('base64')

const args = process.argv.slice(2)
const write = args.includes('--write')
const confirmedProject = args
  .find((a) => a.startsWith('--project='))
  ?.slice('--project='.length)

if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
  throw new Error('FIREBASE_SERVICE_ACCOUNT is not set')
}
const key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
console.log(`Target project: ${key.project_id}`)
if (write && confirmedProject !== key.project_id) {
  throw new Error(
    `Refusing to write: add --project=${key.project_id} to confirm this is the project you mean`
  )
}

initializeApp({ credential: cert(key) })
const db = getFirestore()

// Only where you are the only person. Counts only: no names in the output.
const existing = await db.collection('users').get()
const others = existing.docs.filter((d) => !d.id.startsWith('demo-'))
if (others.length > 1) {
  throw new Error(
    `Refusing: ${others.length} accounts are already in this project. ` +
      'This is for an empty project where you are the only person.'
  )
}
if (others.length === 0) {
  throw new Error(
    'Nobody has signed in here yet. Open the app with this project, sign in once and run this again.'
  )
}
const me = others[0]
const mine = (await me.ref.collection('locations').get()).docs.filter(
  (d) => !d.id.startsWith('demo-')
)
if (mine.length) {
  throw new Error(
    `Refusing: your account has ${mine.length} entries of its own here, and they would show in the screenshots. Delete them first.`
  )
}

const now = Date.now()
const batch = db.batch()
PEOPLE.forEach((person, index) => {
  const look = { customName: person.name, customPhoto: avatar(person) }
  // You are the first person; the others get an account of their own.
  const ref = index === 0 ? me.ref : db.doc(`users/demo-${index}`)
  if (index === 0) batch.set(ref, look, { merge: true })
  else
    batch.set(ref, {
      userId: ref.id,
      displayName: person.name,
      email: null,
      photoURL: null,
      ...look,
      reminderDays: 0,
      // The app lists people by this.
      lastLogin: Timestamp.fromMillis(now - index * 60 * 1000),
    })
  person.trips.forEach(([daysAgo, cityKey, travelMode], n) => {
    const [city, country, countryCode, latitude, longitude] = CITIES[cityKey]
    batch.set(ref.collection('locations').doc(`demo-${n}`), {
      userId: ref.id,
      city,
      country,
      countryCode,
      latitude,
      longitude,
      travelMode,
      // Not all at the same time of day.
      createdAt: Timestamp.fromMillis(
        now - daysAgo * DAY - ((n * 5) % 9) * 60 * 60 * 1000
      ),
    })
  })
})

const entries = PEOPLE.reduce((n, p) => n + p.trips.length, 0)
if (!write) {
  console.log(
    `Dry run: would write ${PEOPLE.length} people and ${entries} entries. ` +
      `Add --write --project=${key.project_id} to do it.`
  )
} else {
  await batch.commit()
  console.log(`Wrote ${PEOPLE.length} people and ${entries} entries.`)
}
