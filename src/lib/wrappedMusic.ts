// The music behind Električky Wrapped: a slow, layered loop the browser plays
// itself, so there is no sound file. Soft electric-piano chords and a warm
// pad underneath, a bass, a quiet swung beat, a plucked line, and a sparse
// tune on top that leaves room. Sixteen bars in four parts that build:
//
//   A  chords and tune only (the first time round), then the bass comes in
//   B  the beat and the plucked line join, the tune steps back
//   C  other chords, the tune answers itself, a little sleigh bell
//   D  everything, coming home, and thinning out before it goes round again

const BPM = 80
const BEAT = 60 / BPM
const BAR = 4 * BEAT
export const BARS = 16
export const LOOP_SECONDS = BARS * BAR
// Notes between the beats land a little late: a lazy swing.
const SWING = BEAT * 0.09

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
/** When half-beat `n` (0 to 7) of a bar starting at `at` sounds. */
const when = (at: number, n: number) =>
  at + (n * BEAT) / 2 + (n % 2 ? SWING : 0)
/** A little unevenness, the same every time: 0.85 to 1. */
const touch = (bar: number, n: number) => 1 - 0.05 * ((bar * 7 + n * 3) % 4)

// One chord a bar. `keys` are the piano's notes, `bass` its root.
const C9 = { keys: [55, 59, 62, 64], bass: 48 }
const Am9 = { keys: [55, 59, 60, 64], bass: 45 }
const F9 = { keys: [57, 60, 64, 67], bass: 41 }
const G6 = { keys: [57, 59, 62, 64], bass: 43 }
const Gadd9 = { keys: [55, 57, 59, 62], bass: 43 }
const Em7 = { keys: [55, 59, 62, 64], bass: 40 }
const Am7 = { keys: [55, 60, 64, 67], bass: 45 }
const Dm9 = { keys: [53, 57, 60, 64], bass: 50 }
const Gsus = { keys: [53, 57, 60, 62], bass: 43 }
const C69 = { keys: [55, 57, 62, 64], bass: 48 }
const CHORDS = [
  ...[C9, Am9, F9, G6],
  ...[C9, Am9, F9, G6],
  ...[F9, Gadd9, Em7, Am7],
  ...[Dm9, Gsus, C9, C69],
]
// The tune: [half-beat, note] pairs for each bar. Mostly rests.
const TUNE: [number, number][][] = [
  [
    [0, 72],
    [3, 74],
    [4, 76],
  ],
  [
    [2, 79],
    [4, 76],
    [7, 74],
  ],
  [
    [0, 72],
    [3, 69],
    [6, 72],
  ],
  [
    [2, 74],
    [4, 71],
  ],
  [],
  [
    [4, 67],
    [6, 69],
  ],
  [
    [0, 72],
    [3, 76],
    [4, 74],
  ],
  [],
  [
    [0, 76],
    [3, 72],
    [4, 69],
  ],
  [
    [0, 74],
    [3, 71],
    [4, 67],
  ],
  [
    [0, 76],
    [2, 79],
    [5, 76],
    [6, 74],
  ],
  [
    [0, 72],
    [4, 69],
  ],
  [
    [0, 77],
    [3, 76],
    [4, 72],
    [6, 69],
  ],
  [
    [0, 74],
    [3, 72],
    [6, 69],
  ],
  [
    [0, 76],
    [4, 79],
  ],
  [],
]
// Which of the chord's notes the plucked line plays on each half-beat.
const PLUCKS = [0, 2, 1, 3, 2, 1, 3, 2]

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
  squash.ratio.value = 3
  squash.attack.value = 0.01
  squash.release.value = 0.25
  squash.connect(to)
  // Takes the edge off the top: nothing here needs to be bright.
  const warm = ctx.createBiquadFilter()
  warm.type = 'lowpass'
  warm.frequency.value = 9000
  warm.Q.value = 0.5
  warm.connect(squash)
  const dry = ctx.createGain()
  dry.gain.value = 1.1
  dry.connect(warm)

  // The room: two seconds of fading hiss to play the notes through.
  const seconds = 2.2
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
  dull.frequency.value = 3800
  const roomLevel = ctx.createGain()
  roomLevel.gain.value = 0.55
  room.connect(dull)
  dull.connect(roomLevel)
  roomLevel.connect(dry)

  // An echo three quarters of a beat long, for the tune.
  const echo = ctx.createDelay(1)
  echo.delayTime.value = BEAT * 0.75
  const again = ctx.createGain()
  again.gain.value = 0.3
  const echoTone = ctx.createBiquadFilter()
  echoTone.type = 'lowpass'
  echoTone.frequency.value = 2200
  echo.connect(echoTone)
  echoTone.connect(again)
  again.connect(echo)
  const echoLevel = ctx.createGain()
  echoLevel.gain.value = 0.22
  echoTone.connect(echoLevel)
  echoLevel.connect(dry)
  echoLevel.connect(room)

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

  // A second of hiss, for the beat's brushes.
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const roll = dice(7)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = roll()

  return { dry, near: send(0.3, 0), far: send(0.5, 0.6), noise }
}

// An electric piano: each note is a tone bent by a second one, strongly at
// the start (the "tine") and hardly at all as it rings on.
const keys = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  notes: number[],
  at: number,
  length: number,
  loud: number
) => {
  notes.forEach((midi, i) => {
    // Rolled from the bottom up, like a hand.
    const t = at + i * 0.016
    const pitch = hz(midi)
    const tone = ctx.createOscillator()
    tone.type = 'sine'
    tone.frequency.value = pitch
    const bend = ctx.createOscillator()
    bend.type = 'sine'
    bend.frequency.value = pitch
    const depth = ctx.createGain()
    depth.gain.setValueAtTime(pitch * 1.5, t)
    depth.gain.exponentialRampToValueAtTime(pitch * 0.5, t + 0.5)
    bend.connect(depth)
    depth.connect(tone.frequency)
    const level = ctx.createGain()
    const peak = (loud * 0.085) / Math.sqrt(notes.length / 4)
    const held = Math.max(t + 0.6, at + length - 0.25)
    level.gain.setValueAtTime(0.0001, t)
    level.gain.exponentialRampToValueAtTime(peak, t + 0.008)
    level.gain.exponentialRampToValueAtTime(peak * 0.4, t + 0.6)
    level.gain.setValueAtTime(peak * 0.4, held)
    level.gain.linearRampToValueAtTime(0.0001, held + 0.4)
    tone.connect(level)
    level.connect(bus.near)
    for (const part of [tone, bend]) {
      part.start(t)
      part.stop(held + 0.45)
    }
  })
}

// A warm bed under everything, slowly opening and closing.
const pad = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  notes: number[],
  at: number,
  open: number
) => {
  const soft = ctx.createBiquadFilter()
  soft.type = 'lowpass'
  soft.frequency.setValueAtTime(open * 0.7, at)
  soft.frequency.linearRampToValueAtTime(open, at + BAR / 2)
  soft.frequency.linearRampToValueAtTime(open * 0.7, at + BAR)
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.linearRampToValueAtTime(0.032, at + 0.8)
  level.gain.setValueAtTime(0.032, at + BAR - 0.2)
  level.gain.linearRampToValueAtTime(0.0001, at + BAR + 0.9)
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
      tone.stop(at + BAR + 1)
    }
  }
}

// The tune's voice: round and glassy, low enough not to pierce.
const chime = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  midi: number,
  at: number,
  loud: number
) => {
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.exponentialRampToValueAtTime(0.23 * loud, at + 0.012)
  level.gain.exponentialRampToValueAtTime(0.0001, at + 1.7)
  level.connect(bus.far)
  // The note, and quietly its octave and the fifth above that.
  for (const [times, share, rings] of [
    [1, 1, 1.75],
    [2, 0.35, 1],
    [3, 0.08, 0.4],
  ]) {
    const tone = ctx.createOscillator()
    tone.type = 'sine'
    tone.frequency.value = hz(midi) * times
    const part = ctx.createGain()
    part.gain.setValueAtTime(share, at)
    part.gain.exponentialRampToValueAtTime(0.0001, at + rings)
    tone.connect(part)
    part.connect(level)
    tone.start(at)
    tone.stop(at + 1.8)
  }
}

// The plucked line: short, muted notes that close as they ring.
const pluck = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  midi: number,
  at: number,
  loud: number
) => {
  const tone = ctx.createOscillator()
  tone.type = 'triangle'
  tone.frequency.value = hz(midi)
  const close = ctx.createBiquadFilter()
  close.type = 'lowpass'
  close.frequency.setValueAtTime(3200, at)
  close.frequency.exponentialRampToValueAtTime(900, at + 0.25)
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.exponentialRampToValueAtTime(0.15 * loud, at + 0.005)
  level.gain.exponentialRampToValueAtTime(0.0001, at + 0.34)
  tone.connect(close)
  close.connect(level)
  level.connect(bus.near)
  tone.start(at)
  tone.stop(at + 0.36)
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
  level.gain.linearRampToValueAtTime(0.17 * loud, at + 0.03)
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
  tone.frequency.setValueAtTime(130, at)
  tone.frequency.exponentialRampToValueAtTime(50, at + 0.11)
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.linearRampToValueAtTime(0.32 * loud, at + 0.005)
  level.gain.exponentialRampToValueAtTime(0.0001, at + 0.24)
  tone.connect(level)
  level.connect(bus.dry)
  tone.start(at)
  tone.stop(at + 0.26)
}

// A burst of hiss through a filter: the brush on beats two and four, the
// ticking in between, and the sleigh bell.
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
  band.Q.value = kind === 'bandpass' ? (pitch > 5000 ? 5 : 0.9) : 0.7
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.linearRampToValueAtTime(loud, at + 0.004)
  level.gain.exponentialRampToValueAtTime(0.0001, at + length)
  source.connect(band)
  band.connect(level)
  level.connect(to)
  // A different stretch of the hiss each time.
  source.start(at, (at * 7.3) % 0.8, length + 0.02)
}

const brush = (ctx: BaseAudioContext, bus: MusicBus, at: number) => {
  hiss(ctx, bus.near, bus.noise, at, 'bandpass', 1700, 0.13, 0.16)
  // A soft knock under it.
  const tone = ctx.createOscillator()
  tone.type = 'triangle'
  tone.frequency.setValueAtTime(210, at)
  tone.frequency.exponentialRampToValueAtTime(150, at + 0.07)
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.linearRampToValueAtTime(0.08, at + 0.004)
  level.gain.exponentialRampToValueAtTime(0.0001, at + 0.09)
  tone.connect(level)
  level.connect(bus.near)
  tone.start(at)
  tone.stop(at + 0.1)
}

/**
 * Schedules one bar (0 to BARS - 1) to start at `at`, in the context's time.
 * `round` is how many times the loop has already gone round: the very first
 * bars start bare, later rounds keep a little of the beat there.
 */
export const scheduleBar = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  bar: number,
  at: number,
  round = 0
) => {
  const part = Math.floor(bar / 4) // 0 to 3: A, B, C, D
  const chord = CHORDS[bar]
  const opening = part === 0 && round === 0
  const ending = bar === BARS - 1

  pad(ctx, bus, chord.keys, at, part === 2 ? 1700 : part === 3 ? 1400 : 1000)

  // Piano: the chord on the one, and a lighter touch of it later in the bar.
  keys(ctx, bus, chord.keys, at, BAR * 0.95, 1)
  if (!opening && !ending) {
    const again = part === 2 ? 5 : 3
    keys(ctx, bus, chord.keys.slice(1), when(at, again), BEAT * 1.1, 0.55)
  }

  // Bass: stays out of the first two bars, then long notes, then it moves.
  if (!(opening && bar < 2)) {
    if (opening || ending) bass(ctx, bus, chord.bass, at, BEAT * 3, 0.8)
    else {
      bass(ctx, bus, chord.bass, at, BEAT * 1.4, 1)
      bass(ctx, bus, chord.bass, when(at, 3), BEAT * 0.9, 0.75)
      bass(ctx, bus, chord.bass + 7, when(at, 6), BEAT * 0.9, 0.7)
    }
  }

  for (const [n, midi] of TUNE[bar]) {
    chime(ctx, bus, midi, when(at, n), touch(bar, n))
  }

  // The plucked line, an octave above the piano.
  if ((part === 1 || part === 3) && !ending) {
    PLUCKS.forEach((which, n) => {
      const loud = (n % 2 ? 0.75 : 1) * touch(bar, n)
      pluck(ctx, bus, chord.keys[which] + 12, when(at, n), loud)
    })
  }

  // The beat: nothing at the very start, only a pulse when A comes round
  // again, the full pattern from B on, and a breath in the last bar.
  if (!opening) {
    const light = part === 0 || ending
    kick(ctx, bus, at, light ? 0.7 : 1)
    if (!light) {
      kick(ctx, bus, when(at, bar % 2 ? 3 : 5), 0.8)
      brush(ctx, bus, when(at, 2))
      brush(ctx, bus, when(at, 6))
    }
    if (!ending) {
      for (let n = 0; n < 8; n++) {
        const loud = (light ? 0.03 : 0.055) * (n % 2 ? 1 : 0.6) * touch(bar, n)
        hiss(ctx, bus.dry, bus.noise, when(at, n), 'highpass', 6000, loud, 0.04)
      }
    }
  }

  // A little sleigh bell on two and four, in the second half only.
  if (part >= 2 && !ending) {
    for (const n of [2, 6]) {
      const t = when(at, n)
      hiss(ctx, bus.near, bus.noise, t, 'bandpass', 6800, 0.045, 0.09)
      hiss(ctx, bus.near, bus.noise, t + 0.03, 'bandpass', 8600, 0.028, 0.07)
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
