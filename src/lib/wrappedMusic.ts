// The music behind Električky Wrapped: a cheerful, bouncy loop the browser
// plays itself, so there is no sound file. A marimba carries the tune over
// short bright chords, a bass that bounces with them, claps, a shaker and a
// little sleigh bell. Thirty-two bars in four parts of eight:
//
//   hook   the tune, bare for two bars the first time, then bass and beat
//   verse  a calmer tune lower down, a kick on every beat and claps
//   lift   other chords, the tune climbs, sleigh bell and a glockenspiel
//   hook   the tune again with everything, the glockenspiel on top

const BPM = 116
const BEAT = 60 / BPM
const BAR = 4 * BEAT
export const BARS = 32
export const LOOP_SECONDS = BARS * BAR

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
const STEPS: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
}
/** A bar of tune as written below: eight half-beats, a dot for a rest. */
const line = (text: string) =>
  text
    .split(' ')
    .map((n) => (n === '.' ? 0 : 12 * (Number(n[1]) + 1) + STEPS[n[0]]))
/** When half-beat `n` (0 to 7) of a bar starting at `at` sounds. */
const when = (at: number, n: number) => at + (n * BEAT) / 2
/** A little unevenness, the same every time: 0.85 to 1. */
const touch = (bar: number, n: number) => 1 - 0.05 * ((bar * 7 + n * 3) % 4)

// The chords: what the short chords play, and the bass under them.
const C = { notes: [60, 64, 67], bass: 48 }
const G = { notes: [59, 62, 67], bass: 43 }
const Am = { notes: [60, 64, 69], bass: 45 }
const F = { notes: [60, 65, 69], bass: 41 }
const CoverE = { notes: [60, 64, 67], bass: 52 }
const HOME = [C, G, Am, F, C, G, F, G]
const AWAY = [F, G, CoverE, Am, F, G, C, C]
const CHORDS = [...HOME, ...HOME, ...AWAY, ...HOME]

const HOOK = [
  'E5 . E5 G5 . . E5 .',
  'D5 . . B4 D5 . G5 .',
  'E5 . E5 A5 . . G5 .',
  'F5 . E5 . C5 . . .',
  'E5 . E5 G5 . . C6 .',
  'B5 . G5 . D5 . G5 .',
  'A5 . G5 F5 . E5 D5 .',
  'D5 . . . G5 . . .',
]
const VERSE = [
  'C5 . . C5 D5 . E5 .',
  'D5 . . . B4 . G4 .',
  'A4 . . C5 E5 . D5 .',
  'C5 . . . A4 . . .',
  'C5 . . C5 D5 . E5 .',
  'G5 . . . D5 . B4 .',
  'C5 . D5 E5 . . F5 .',
  'D5 . . G5 . . G5 A5',
]
const LIFT = [
  'A5 . . F5 A5 . C6 .',
  'B5 . . G5 D5 . . .',
  'G5 . E5 G5 . . C6 .',
  'A5 . . . E5 . C5 .',
  'F5 . A5 C6 . . A5 .',
  'G5 . B5 D6 . . B5 .',
  'C6 . . G5 E5 . G5 .',
  'C5 . . . . E5 G5 E5',
]
const TUNE = [...HOOK, ...VERSE, ...LIFT, ...HOOK].map(line)
// The chords and the bass share one bounce: three, three, two.
const BOUNCE = [0, 3, 6]
// A run up the glockenspiel into the next part.
const RUN = line('. . . . G5 A5 C6 D6')

/**
 * Where the sound goes. `dry` is straight out; `near` also gets a little of
 * the room; `far` gets more of it, and an echo.
 */
export interface MusicBus {
  dry: AudioNode
  near: AudioNode
  far: AudioNode
  noise: AudioBuffer
}

// A fixed sequence of "random" numbers, so every run sounds the same.
const dice = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647
  return (seed / 2147483647) * 2 - 1
}

/** Builds the mixer on a context: returns where to send notes. */
export const makeBus = (ctx: BaseAudioContext, to: AudioNode): MusicBus => {
  const squash = ctx.createDynamicsCompressor()
  squash.threshold.value = -16
  squash.ratio.value = 4
  squash.attack.value = 0.003
  squash.release.value = 0.2
  // A ceiling after it: the loudest hits are rounded off, never cut off.
  const ceiling = ctx.createWaveShaper()
  const curve = new Float32Array(2049)
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1
    const over = Math.abs(x) - 0.6
    curve[i] =
      over <= 0 ? x : Math.sign(x) * (0.6 + 0.3 * Math.tanh(over / 0.3))
  }
  ceiling.curve = curve
  squash.connect(ceiling)
  ceiling.connect(to)
  const dry = ctx.createGain()
  dry.gain.value = 1
  dry.connect(squash)

  // The room: a second of fading hiss to play the notes through.
  const seconds = 1.2
  const length = Math.floor(ctx.sampleRate * seconds)
  const shape = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let side = 0; side < 2; side++) {
    const roll = dice(11 + side * 20)
    const data = shape.getChannelData(side)
    for (let i = 0; i < length; i++) data[i] = roll() * (1 - i / length) ** 3
  }
  const room = ctx.createConvolver()
  room.buffer = shape
  const dull = ctx.createBiquadFilter()
  dull.type = 'lowpass'
  dull.frequency.value = 5000
  const roomLevel = ctx.createGain()
  roomLevel.gain.value = 0.4
  room.connect(dull)
  dull.connect(roomLevel)
  roomLevel.connect(dry)

  // An echo three quarters of a beat long, for the tune.
  const echo = ctx.createDelay(1)
  echo.delayTime.value = BEAT * 0.75
  const again = ctx.createGain()
  again.gain.value = 0.25
  const echoTone = ctx.createBiquadFilter()
  echoTone.type = 'lowpass'
  echoTone.frequency.value = 2600
  echo.connect(echoTone)
  echoTone.connect(again)
  again.connect(echo)
  const echoLevel = ctx.createGain()
  echoLevel.gain.value = 0.2
  echoTone.connect(echoLevel)
  echoLevel.connect(dry)

  const send = (toRoom: number, toEcho: number) => {
    const input = ctx.createGain()
    input.connect(dry)
    const roomSend = ctx.createGain()
    roomSend.gain.value = toRoom
    input.connect(roomSend)
    roomSend.connect(room)
    if (toEcho) {
      const echoSend = ctx.createGain()
      echoSend.gain.value = toEcho
      input.connect(echoSend)
      echoSend.connect(echo)
    }
    return input
  }

  // A second of hiss, for the claps, the shaker and the sleigh bell.
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const roll = dice(7)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = roll()

  return { dry, near: send(0.25, 0), far: send(0.35, 0.5), noise }
}

// Struck notes: a tone and a quiet higher ring that dies sooner. Short and
// woody for the marimba, long and thin for the glockenspiel.
const struck = (
  ctx: BaseAudioContext,
  to: AudioNode,
  midi: number,
  at: number,
  loud: number,
  rings: number,
  ring: [times: number, share: number, rings: number]
) => {
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.exponentialRampToValueAtTime(loud, at + 0.004)
  level.gain.exponentialRampToValueAtTime(0.0001, at + rings)
  level.connect(to)
  for (const [times, share, lasts] of [[1, 1, rings], ring]) {
    const tone = ctx.createOscillator()
    tone.type = 'sine'
    tone.frequency.value = hz(midi) * times
    const part = ctx.createGain()
    part.gain.setValueAtTime(share, at)
    part.gain.exponentialRampToValueAtTime(0.0001, at + lasts)
    tone.connect(part)
    part.connect(level)
    tone.start(at)
    tone.stop(at + rings + 0.05)
  }
}
const marimba = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  midi: number,
  at: number,
  loud: number
) => struck(ctx, bus.far, midi, at, 0.36 * loud, 0.75, [4, 0.3, 0.14])
const glock = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  midi: number,
  at: number,
  loud: number
) => struck(ctx, bus.far, midi, at, 0.1 * loud, 1.3, [2.76, 0.2, 0.5])

// The short bright chords.
const stab = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  notes: number[],
  at: number,
  loud: number
) => {
  const close = ctx.createBiquadFilter()
  close.type = 'lowpass'
  close.frequency.setValueAtTime(4200, at)
  close.frequency.exponentialRampToValueAtTime(1300, at + 0.22)
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.exponentialRampToValueAtTime(0.15 * loud, at + 0.005)
  level.gain.exponentialRampToValueAtTime(0.0001, at + 0.38)
  close.connect(level)
  level.connect(bus.near)
  for (const midi of notes) {
    // Each note and, more quietly, its octave.
    for (const [up, kind, share] of [
      [0, 'triangle', 1],
      [12, 'sine', 0.35],
    ] as const) {
      const tone = ctx.createOscillator()
      tone.type = kind
      tone.frequency.value = hz(midi + up)
      const part = ctx.createGain()
      part.gain.value = share
      tone.connect(part)
      part.connect(close)
      tone.start(at)
      tone.stop(at + 0.4)
    }
  }
}

// A quiet bed that holds the chord between the short ones.
const pad = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  notes: number[],
  at: number
) => {
  const soft = ctx.createBiquadFilter()
  soft.type = 'lowpass'
  soft.frequency.value = 1800
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.linearRampToValueAtTime(0.03, at + 0.3)
  level.gain.setValueAtTime(0.03, at + BAR - 0.1)
  level.gain.linearRampToValueAtTime(0.0001, at + BAR + 0.3)
  soft.connect(level)
  level.connect(bus.near)
  for (const midi of notes) {
    // Two of each, a touch apart, for width.
    for (const cents of [-7, 7]) {
      const tone = ctx.createOscillator()
      tone.type = 'sawtooth'
      tone.frequency.value = hz(midi)
      tone.detune.value = cents
      tone.connect(soft)
      tone.start(at)
      tone.stop(at + BAR + 0.35)
    }
  }
}

const bass = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  midi: number,
  at: number,
  length: number,
  loud: number
) => {
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.linearRampToValueAtTime(0.14 * loud, at + 0.02)
  level.gain.exponentialRampToValueAtTime(0.0001, at + length)
  level.connect(bus.dry)
  // An octave up as well: a phone's speaker has no low notes.
  for (const [up, kind, share] of [
    [0, 'sine', 1],
    [12, 'triangle', 0.6],
  ] as const) {
    const tone = ctx.createOscillator()
    tone.type = kind
    tone.frequency.value = hz(midi + up)
    const part = ctx.createGain()
    part.gain.value = share
    tone.connect(part)
    part.connect(level)
    tone.start(at)
    tone.stop(at + length + 0.05)
  }
}

const kick = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  at: number,
  loud: number
) => {
  const tone = ctx.createOscillator()
  tone.type = 'sine'
  tone.frequency.setValueAtTime(140, at)
  tone.frequency.exponentialRampToValueAtTime(52, at + 0.1)
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.linearRampToValueAtTime(0.24 * loud, at + 0.004)
  level.gain.exponentialRampToValueAtTime(0.0001, at + 0.2)
  tone.connect(level)
  level.connect(bus.dry)
  tone.start(at)
  tone.stop(at + 0.22)
}

// A burst of hiss through a filter: claps, the shaker, the sleigh bell.
const hiss = (
  ctx: BaseAudioContext,
  to: AudioNode,
  noise: AudioBuffer,
  at: number,
  kind: BiquadFilterType,
  pitch: number,
  loud: number,
  length: number
) => {
  const source = ctx.createBufferSource()
  source.buffer = noise
  const band = ctx.createBiquadFilter()
  band.type = kind
  band.frequency.value = pitch
  band.Q.value = kind === 'bandpass' ? (pitch > 5000 ? 5 : 1.1) : 0.7
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.linearRampToValueAtTime(loud, at + 0.003)
  level.gain.exponentialRampToValueAtTime(0.0001, at + length)
  source.connect(band)
  band.connect(level)
  level.connect(to)
  // A different stretch of the hiss each time.
  source.start(at, (at * 7.3) % 0.8, length + 0.02)
}

// Several hands, not quite together.
const clap = (ctx: BaseAudioContext, bus: MusicBus, at: number) => {
  hiss(ctx, bus.near, bus.noise, at, 'bandpass', 1500, 0.09, 0.03)
  hiss(ctx, bus.near, bus.noise, at + 0.011, 'bandpass', 1700, 0.1, 0.03)
  hiss(ctx, bus.near, bus.noise, at + 0.023, 'bandpass', 1600, 0.15, 0.14)
}

/**
 * Schedules one bar (0 to BARS - 1) to start at `at`, in the context's time.
 * `round` is how many times the loop has already gone round: the very first
 * bars start bare, later rounds keep the beat going there.
 */
export const scheduleBar = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  bar: number,
  at: number,
  round = 0
) => {
  const part = Math.floor(bar / 8) // 0 hook, 1 verse, 2 lift, 3 hook again
  const chord = CHORDS[bar]
  // The first two bars ever: tune and chords only.
  const bare = round === 0 && bar < 2
  // The rest of the first hook: lighter than what follows.
  const light = part === 0
  // The last bar of the verse and of the loop: a run into what comes next.
  const turn = bar % 16 === 15

  pad(ctx, bus, chord.notes, at)
  for (const n of BOUNCE) {
    stab(ctx, bus, chord.notes, when(at, n), (n ? 0.8 : 1) * touch(bar, n))
  }
  // From the lift on, one more just before the next bar, to push it along.
  if (part >= 2) stab(ctx, bus, chord.notes, when(at, 7), 0.6)

  if (!bare) {
    bass(ctx, bus, chord.bass, at, BEAT * 1.3, 1)
    bass(ctx, bus, chord.bass + 12, when(at, 3), BEAT * 0.8, 0.7)
    bass(ctx, bus, chord.bass + 7, when(at, 6), BEAT * 0.9, 0.8)
  }

  TUNE[bar].forEach((midi, n) => {
    if (!midi) return
    marimba(ctx, bus, midi, when(at, n), touch(bar, n))
    // In the last part the glockenspiel plays along on the strong beats, an
    // octave up where that isn't shrill.
    if (part === 3 && n % 4 === 0) {
      glock(ctx, bus, midi > 79 ? midi : midi + 12, when(at, n), 0.8)
    }
  })
  // In the lift it answers on its own instead, every other bar.
  if (part === 2 && bar % 2 === 1) {
    glock(ctx, bus, chord.notes[2] + 12, when(at, 5), 0.8)
    glock(ctx, bus, chord.notes[1] + 12, when(at, 6), 0.7)
  }
  if (turn) {
    RUN.forEach((midi, n) => {
      if (midi) glock(ctx, bus, midi, when(at, n), 0.6 + n * 0.06)
    })
  }

  if (!bare) {
    if (light) {
      // The first hook: a kick on one and three, one clap on four.
      kick(ctx, bus, at, 0.8)
      kick(ctx, bus, when(at, 4), 0.8)
      clap(ctx, bus, when(at, 6))
    } else {
      // After that a kick on every beat, and claps on two and four.
      for (let n = 0; n < 8; n += 2) kick(ctx, bus, when(at, n), n ? 0.85 : 1)
      if (bar % 2) kick(ctx, bus, when(at, 7), 0.7)
      clap(ctx, bus, when(at, 2))
      clap(ctx, bus, when(at, 6))
    }
    // Shaker: every half-beat, leaning on the ones in between.
    for (let n = 0; n < 8; n++) {
      const loud = (light ? 0.045 : 0.07) * (n % 2 ? 1 : 0.55) * touch(bar, n)
      hiss(ctx, bus.dry, bus.noise, when(at, n), 'highpass', 6000, loud, 0.04)
      // From the lift on, an open "tss" between the beats as well.
      if (part >= 2 && n % 2)
        hiss(ctx, bus.dry, bus.noise, when(at, n), 'highpass', 7500, 0.03, 0.1)
    }
  }

  // Sleigh bell on every beat, in the second half only.
  if (part >= 2) {
    for (let n = 0; n < 8; n += 2) {
      const t = when(at, n)
      hiss(ctx, bus.near, bus.noise, t, 'bandpass', 6800, 0.04, 0.08)
      hiss(ctx, bus.near, bus.noise, t + 0.03, 'bandpass', 8600, 0.025, 0.06)
    }
  }
}

/**
 * The music as the story uses it. Nothing sounds before `start`, which must
 * be called from a tap: browsers keep a page quiet until then.
 */
export const createWrappedMusic = () => {
  let ctx: AudioContext | null = null
  let volume: GainNode | null = null
  let bus: MusicBus | null = null
  let timer: ReturnType<typeof setInterval> | undefined
  let nextBar = 0
  let nextAt = 0
  let muted = false
  let resting = false

  // Keeps the next half second of notes lined up.
  const fill = () => {
    if (!ctx || !bus) return
    while (nextAt < ctx.currentTime + 0.5) {
      scheduleBar(ctx, bus, nextBar % BARS, nextAt, Math.floor(nextBar / BARS))
      nextBar++
      nextAt += BAR
    }
  }
  const level = () => (muted ? 0 : 1)

  return {
    get started() {
      return ctx !== null
    },
    start() {
      if (ctx) return
      const Context =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      if (!Context) return
      ctx = new Context()
      volume = ctx.createGain()
      // Fades in over a second, so it doesn't start with a jump.
      volume.gain.setValueAtTime(0, ctx.currentTime)
      volume.gain.linearRampToValueAtTime(level(), ctx.currentTime + 1)
      volume.connect(ctx.destination)
      bus = makeBus(ctx, volume)
      nextAt = ctx.currentTime + 0.1
      fill()
      timer = setInterval(fill, 120)
      if (resting) void ctx.suspend()
      else void ctx.resume()
    },
    setMuted(value: boolean) {
      muted = value
      if (!ctx || !volume) return
      volume.gain.cancelScheduledValues(ctx.currentTime)
      volume.gain.setTargetAtTime(level(), ctx.currentTime, 0.08)
    },
    /** Stops where it is (the story is paused or out of sight)… */
    rest() {
      resting = true
      if (ctx?.state === 'running') void ctx.suspend()
    },
    /** …and carries on from there. */
    wake() {
      resting = false
      if (ctx?.state === 'suspended') void ctx.resume()
    },
    stop() {
      clearInterval(timer)
      const old = ctx
      ctx = null
      volume = null
      bus = null
      if (old) void old.close()
    },
  }
}

export type WrappedMusic = ReturnType<typeof createWrappedMusic>
