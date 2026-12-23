// The music behind Električky Wrapped: a short loop the browser plays itself,
// so there is no sound file. Soft chords, a bell line over them, a little
// sleigh bell and a quiet beat. Eight bars, then round again.

const BPM = 84
const BEAT = 60 / BPM
const BAR = 4 * BEAT
export const BARS = 8
export const LOOP_SECONDS = BARS * BAR

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

// One chord a bar: C, A minor, F, G, twice.
const CHORDS = [
  { pad: [60, 64, 67, 71], bass: 48 },
  { pad: [57, 60, 64, 67], bass: 45 },
  { pad: [53, 57, 60, 64], bass: 41 },
  { pad: [55, 59, 62, 64], bass: 43 },
]
// The bell line, eight half-beats a bar (0 is a rest).
const BELLS = [
  [76, 79, 0, 84, 0, 79, 76, 0],
  [76, 81, 0, 84, 0, 81, 76, 0],
  [77, 81, 0, 84, 0, 81, 77, 0],
  [74, 79, 0, 83, 0, 86, 83, 79],
  [84, 0, 79, 76, 0, 79, 84, 0],
  [84, 0, 81, 76, 0, 81, 83, 84],
  [81, 0, 77, 72, 0, 77, 81, 0],
  [83, 0, 79, 74, 0, 79, 0, 0],
]

/** Where the sound goes: the bells also feed an echo. */
export interface MusicBus {
  out: AudioNode
  echo: AudioNode
  noise: AudioBuffer
}

/** Builds the mixer on a context: returns where to send notes. */
export const makeBus = (ctx: BaseAudioContext, to: AudioNode): MusicBus => {
  const squash = ctx.createDynamicsCompressor()
  squash.threshold.value = -18
  squash.ratio.value = 3
  squash.connect(to)
  const out = ctx.createGain()
  out.gain.value = 0.9
  out.connect(squash)

  // An echo three quarters of a beat long, for the bells.
  const echo = ctx.createDelay(1)
  echo.delayTime.value = BEAT * 0.75
  const again = ctx.createGain()
  again.gain.value = 0.32
  const dull = ctx.createBiquadFilter()
  dull.type = 'lowpass'
  dull.frequency.value = 2600
  echo.connect(dull)
  dull.connect(again)
  again.connect(echo)
  const wet = ctx.createGain()
  wet.gain.value = 0.3
  dull.connect(wet)
  wet.connect(out)

  // A second of hiss, for the sleigh bell and the brush.
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const data = noise.getChannelData(0)
  let seed = 7
  for (let i = 0; i < data.length; i++) {
    // A fixed sequence, so every run sounds the same.
    seed = (seed * 16807) % 2147483647
    data[i] = (seed / 2147483647) * 2 - 1
  }
  return { out, echo, noise }
}

const bell = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  midi: number,
  at: number
) => {
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.exponentialRampToValueAtTime(0.2, at + 0.008)
  level.gain.exponentialRampToValueAtTime(0.0001, at + 1.3)
  level.connect(bus.out)
  level.connect(bus.echo)
  // The note, its octave, and a quiet ring a little over two octaves up.
  for (const [times, share] of [
    [1, 1],
    [2, 0.28],
    [4.07, 0.1],
  ]) {
    const tone = ctx.createOscillator()
    tone.type = 'sine'
    tone.frequency.value = hz(midi) * times
    const part = ctx.createGain()
    part.gain.value = share
    tone.connect(part)
    part.connect(level)
    tone.start(at)
    tone.stop(at + 1.35)
  }
}

const pad = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  notes: number[],
  at: number
) => {
  const soft = ctx.createBiquadFilter()
  soft.type = 'lowpass'
  soft.frequency.value = 1100
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.linearRampToValueAtTime(0.07, at + 0.5)
  level.gain.setValueAtTime(0.07, at + BAR - 0.3)
  level.gain.linearRampToValueAtTime(0.0001, at + BAR + 0.5)
  soft.connect(level)
  level.connect(bus.out)
  for (const midi of notes) {
    const tone = ctx.createOscillator()
    tone.type = 'triangle'
    tone.frequency.value = hz(midi)
    // A touch out of tune with itself, for warmth.
    tone.detune.value = midi % 2 ? 5 : -5
    tone.connect(soft)
    tone.start(at)
    tone.stop(at + BAR + 0.55)
  }
}

const bass = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  midi: number,
  at: number,
  length: number
) => {
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.linearRampToValueAtTime(0.12, at + 0.03)
  level.gain.exponentialRampToValueAtTime(0.0001, at + length)
  level.connect(bus.out)
  // An octave up as well: a phone's speaker has no low notes.
  for (const [up, kind] of [
    [0, 'sine'],
    [12, 'triangle'],
  ] as const) {
    const tone = ctx.createOscillator()
    tone.type = kind
    tone.frequency.value = hz(midi + up)
    tone.connect(level)
    tone.start(at)
    tone.stop(at + length + 0.05)
  }
}

const thump = (ctx: BaseAudioContext, bus: MusicBus, at: number) => {
  const tone = ctx.createOscillator()
  tone.type = 'sine'
  tone.frequency.setValueAtTime(150, at)
  tone.frequency.exponentialRampToValueAtTime(52, at + 0.12)
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.linearRampToValueAtTime(0.26, at + 0.005)
  level.gain.exponentialRampToValueAtTime(0.0001, at + 0.22)
  tone.connect(level)
  level.connect(bus.out)
  tone.start(at)
  tone.stop(at + 0.25)
}

// A burst of hiss through a filter: high and short for the sleigh bell,
// lower and softer for the brush on beats two and four.
const hiss = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  at: number,
  pitch: number,
  loud: number,
  length: number
) => {
  const source = ctx.createBufferSource()
  source.buffer = bus.noise
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = pitch
  band.Q.value = pitch > 5000 ? 6 : 1.2
  const level = ctx.createGain()
  level.gain.setValueAtTime(0.0001, at)
  level.gain.linearRampToValueAtTime(loud, at + 0.004)
  level.gain.exponentialRampToValueAtTime(0.0001, at + length)
  source.connect(band)
  band.connect(level)
  level.connect(bus.out)
  // A different stretch of the hiss each time.
  source.start(at, (at * 7.3) % 0.8, length + 0.02)
}

/** Schedules one bar (0 to BARS - 1) to start at `at`, in the context's time. */
export const scheduleBar = (
  ctx: BaseAudioContext,
  bus: MusicBus,
  bar: number,
  at: number
) => {
  const chord = CHORDS[bar % CHORDS.length]
  pad(ctx, bus, chord.pad, at)
  bass(ctx, bus, chord.bass, at, BEAT * 1.8)
  bass(ctx, bus, chord.bass, at + BEAT * 2.5, BEAT * 1.2)
  BELLS[bar % BELLS.length].forEach((midi, half) => {
    if (midi) bell(ctx, bus, midi, at + (half * BEAT) / 2)
  })
  for (let beat = 0; beat < 4; beat++) {
    const t = at + beat * BEAT
    if (beat % 2 === 0) thump(ctx, bus, t)
    else hiss(ctx, bus, t, 1800, 0.07, 0.14)
    // Sleigh bell: on the beat and, quieter, between beats.
    hiss(ctx, bus, t, 8200, 0.05, 0.07)
    hiss(ctx, bus, t + BEAT / 2, 8200, 0.028, 0.05)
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
      scheduleBar(ctx, bus, nextBar % BARS, nextAt)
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
