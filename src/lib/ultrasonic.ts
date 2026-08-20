import { sensors } from "@/lib/sensors";

/**
 * Ultrasonic data-over-sound link — chord protocol.
 *
 * The faculty phone holds a chord of near-ultrasonic tones that *is* the
 * session's 2-digit beacon:
 *
 *   pilot tone  +  one of ten "tens" tones  +  one of ten "units" tones
 *
 * There is no frame, no sync marker, no ordering and no checksum, so a
 * listening phone can start at any instant and does not care what it missed.
 * Any ~300 ms of audio carries the whole message.
 *
 * Every tone is emitted twice — once in a low band and once mirrored into a
 * higher band — so a phone that rolls off at the top of the spectrum still
 * decodes from the low copy and vice versa.
 *
 * The listener measures each frequency with a Goertzel filter per block and
 * integrates power over ~250 ms, which buys a large signal-to-noise margin over
 * speech, wind and clatter (all of which are spread out in time and frequency,
 * while the beacon tones stay put and add up).
 */

export const BEACON_DIGITS = 2;
export const DIGITS = 10;

/** Low-band layout. */
export const PILOT_FREQ = 15300;
export const TENS_BASE = 15500;
export const UNITS_BASE = 16600;
export const DIGIT_STEP = 100;
/** The whole low band is mirrored this far up for band diversity. */
export const MIRROR_OFFSET = 2300;

/** Emitter duty cycle: plenty of margin over the ~250 ms a listener needs. */
export const BURST_MS = 700;
export const REST_MS = 300;
/** Combined peak gain across all six oscillators. */
export const EMIT_GAIN = 0.5;
/** Multiplier applied when the faculty turns on "boost" for a rough room. */
export const BOOST_MULTIPLIER = 2.1;

export type ToneGroup = "pilot" | "tens" | "units";
export type Band = "low" | "high";

export interface ToneSpec {
  group: ToneGroup;
  digit: number | null;
  band: Band;
  frequency: number;
}

function lowFrequency(group: ToneGroup, digit: number): number {
  if (group === "pilot") return PILOT_FREQ;
  const base = group === "tens" ? TENS_BASE : UNITS_BASE;
  return base + digit * DIGIT_STEP;
}

/** Both band copies of one tone. */
export function toneFrequencies(group: ToneGroup, digit = 0): [number, number] {
  const low = lowFrequency(group, digit);
  return [low, low + MIRROR_OFFSET];
}

export const ALL_TONES: ToneSpec[] = (() => {
  const out: ToneSpec[] = [];
  const push = (group: ToneGroup, digit: number | null) => {
    const [low, high] = toneFrequencies(group, digit ?? 0);
    out.push({ group, digit, band: "low", frequency: low });
    out.push({ group, digit, band: "high", frequency: high });
  };
  push("pilot", null);
  for (let d = 0; d < DIGITS; d++) push("tens", d);
  for (let d = 0; d < DIGITS; d++) push("units", d);
  return out;
})();

export function normaliseBeacon(beacon: string | null | undefined): string | null {
  if (!beacon) return null;
  const digits = beacon.replace(/\D/g, "");
  if (digits.length !== BEACON_DIGITS) return null;
  return digits;
}

/** Beacon "47" -> the six frequencies the emitter holds. */
export function chordFor(beacon: string): number[] {
  const tens = Number(beacon[0] ?? 0);
  const units = Number(beacon[1] ?? 0);
  return [
    ...toneFrequencies("pilot"),
    ...toneFrequencies("tens", tens),
    ...toneFrequencies("units", units),
  ];
}

/* ------------------------------------------------------------------ */
/* Emitter (faculty device)                                            */
/* ------------------------------------------------------------------ */

const OSC_COUNT = 6;

export class UltrasonicEmitter {
  private ctx: AudioContext | null = null;
  private oscs: OscillatorNode[] = [];
  private gain: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextBurstTime = 0;
  private boost = false;

  constructor(private readonly getBeacon: () => string | null) {}

  get running() {
    return this.ctx !== null;
  }

  setBoost(on: boolean) {
    this.boost = on;
  }

  private get peakGain() {
    // Six oscillators sum into one gain node; scale so the peak stays safe.
    return (EMIT_GAIN * (this.boost ? BOOST_MULTIPLIER : 1)) / OSC_COUNT;
  }

  async start(): Promise<void> {
    if (this.ctx) return;
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) throw new Error("This browser cannot generate audio.");

    const ctx = new Ctor();
    if (ctx.state === "suspended") await ctx.resume();

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.connect(ctx.destination);

    const initial = chordFor("00");
    const oscs = initial.map((frequency) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(frequency, ctx.currentTime);
      osc.connect(gain);
      osc.start();
      return osc;
    });

    this.ctx = ctx;
    this.oscs = oscs;
    this.gain = gain;
    this.nextBurstTime = ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 200);
    this.schedule();
  }

  private schedule() {
    const ctx = this.ctx;
    const gain = this.gain;
    if (!ctx || !gain || this.oscs.length !== OSC_COUNT) return;

    const horizon = ctx.currentTime + 1.2;
    while (this.nextBurstTime < horizon) {
      const beacon = normaliseBeacon(this.getBeacon());
      if (!beacon) {
        this.nextBurstTime = Math.max(this.nextBurstTime, ctx.currentTime) + 0.2;
        return;
      }
      const t = Math.max(this.nextBurstTime, ctx.currentTime + 0.02);
      const frequencies = chordFor(beacon);
      frequencies.forEach((frequency, i) => {
        this.oscs[i]?.frequency.setValueAtTime(frequency, t);
      });

      const burst = BURST_MS / 1000;
      const peak = this.peakGain;
      // Gentle ramps: no hard edges into the speaker driver.
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.03);
      gain.gain.setValueAtTime(peak, t + burst - 0.03);
      gain.gain.linearRampToValueAtTime(0, t + burst);

      this.nextBurstTime = t + burst + REST_MS / 1000;
    }
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const osc of this.oscs) {
      try {
        osc.stop();
      } catch {
        /* already stopped */
      }
      osc.disconnect();
    }
    this.oscs = [];
    this.gain?.disconnect();
    void this.ctx?.close();
    this.ctx = null;
    this.gain = null;
  }
}

/* ------------------------------------------------------------------ */
/* Signal processing                                                   */
/* ------------------------------------------------------------------ */

/** Goertzel power of one frequency in a block (linear, normalised by length). */
export function goertzelPower(
  buffer: Float32Array,
  sampleRate: number,
  frequency: number,
): number {
  const n = buffer.length;
  const coeff = 2 * Math.cos((2 * Math.PI * frequency) / sampleRate);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < n; i++) {
    // Hann window suppresses spectral leakage from loud low-frequency noise.
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    const s0 = (buffer[i] ?? 0) * w + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return Math.max(s1 * s1 + s2 * s2 - coeff * s1 * s2, 1e-20) / n;
}

export function goertzelDb(
  buffer: Float32Array,
  sampleRate: number,
  frequency: number,
): number {
  return 10 * Math.log10(goertzelPower(buffer, sampleRate, frequency));
}

/** Rolling per-frequency noise floor (low percentile of recent observations). */
class RollingFloor {
  private ring: number[] = [];
  private index = 0;

  constructor(private readonly size: number) {}

  push(value: number) {
    if (this.ring.length < this.size) this.ring.push(value);
    else {
      this.ring[this.index] = value;
      this.index = (this.index + 1) % this.size;
    }
  }

  get value(): number {
    if (this.ring.length === 0) return -120;
    const sorted = [...this.ring].sort((a, b) => a - b);
    // 20th percentile: the emitter rests 30% of the time, so this lands in the
    // quiet gaps and a held tone can never lift its own floor.
    return sorted[Math.floor(sorted.length * 0.2)] ?? -120;
  }
}

/** Incoherent power integration over the last N blocks. */
class PowerIntegrator {
  private ring: number[] = [];
  private index = 0;
  private sum = 0;

  constructor(private readonly size: number) {}

  push(power: number): number {
    if (this.ring.length < this.size) {
      this.ring.push(power);
      this.sum += power;
    } else {
      this.sum -= this.ring[this.index] ?? 0;
      this.ring[this.index] = power;
      this.sum += power;
      this.index = (this.index + 1) % this.size;
    }
    return this.sum / this.ring.length;
  }
}

/* ------------------------------------------------------------------ */
/* Listener (student device)                                           */
/* ------------------------------------------------------------------ */

const BLOCK_SIZE = 1024;
/**
 * Goertzel window, in samples. Longer than the audio block so neighbouring
 * digit tones (100 Hz apart) fall well outside each other's main lobe.
 */
const WINDOW_SIZE = 4096;
/** ~250 ms of integration at 48 kHz with 1024-sample hops. */
const INTEGRATION_BLOCKS = 12;
/** Rolling noise floor window (~5 s). */
const FLOOR_BLOCKS = 240;
/** A tone must beat its own rolling floor by this much. */
const DETECT_MARGIN_DB = 3.5;
/** ...and the winning digit must beat the runner-up by this much. */
const SEPARATION_DB = 2;
/** Pilot presence gate. */
const PILOT_MARGIN_DB = 4.5;
/** Decisions kept for the majority vote (~320 ms at 48 kHz). */
const VOTE_WINDOW = 15;
/** Agreeing decisions inside that window needed to accept a beacon. */
export const REQUIRED_CONFIRMATIONS = 8;

export interface ListenerHandlers {
  /** Fires once one beacon value wins the rolling majority vote. */
  onBeacon: (beacon: string, snrDb: number) => void;
  onLevel?: (heardTone: boolean) => void;
  onSignal?: (signal: SignalReading) => void;
  onError?: (message: string) => void;
}


export interface ToneBinReading {
  group: ToneGroup;
  digit: number | null;
  band: Band;
  frequency: number;
  db: number;
  floorDb: number;
  marginDb: number;
}

export interface SignalReading {
  strength: number;
  confidence: number;
  /**
   * Tone strength above the live room noise, in dB. This is the proximity
   * ruler: it falls off with distance from the faculty phone, so the server
   * uses it to tell "in the room" from "at the desk".
   */
  snrDb: number;
  /** Progress towards a confirmed lock, 0..1. */
  frameProgress: number;
  confirmations: number;

  requiredConfirmations: number;
  candidate: string | null;
  pilotLocked: boolean;
  tensDigit: number | null;
  unitsDigit: number | null;
  /** Live diagnostics for the debug panel. */
  sampleRate: number;
  blockSize: number;
  hopMs: number;
  integrationMs: number;
  noiseFloorDb: number;
  peakDb: number;
  confidenceDb: number;
  bins: ToneBinReading[];
}

async function openMicrophone(): Promise<MediaStream> {
  // The app keeps a warm mic open while it is in the foreground; clone it so
  // stopping the listener never closes the shared capture.
  const shared = sensors.micStream;
  if (shared && shared.getAudioTracks().some((t: MediaStreamTrack) => t.readyState === "live")) {
    return shared.clone();
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("This browser cannot use the microphone.");
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
    });
  } catch {
    // Some Android browsers reject the whole request over these constraints.
    return await navigator.mediaDevices.getUserMedia({ audio: true });
  }
}

interface GroupPick {
  digit: number | null;
  margin: number;
  separation: number;
  margins: number[];
}

/**
 * Pure decoder: feed it blocks of microphone samples, it returns telemetry and
 * fires a beacon once one value wins the rolling vote. Kept free of Web Audio
 * so it can be exercised directly by tests with synthesised, noisy audio.
 */
export class BeaconDecoder {
  private readonly floors: RollingFloor[];
  private readonly integrators: PowerIntegrator[];
  /** Sliding analysis window, longer than one audio block. */
  private readonly window: Float32Array;
  private windowFilled = 0;
  private decisions: (string | null)[] = [];
  private locked = false;
  readonly hopMs: number;
  readonly integrationMs: number;

  constructor(
    private readonly sampleRate: number,
    private readonly blockSize: number = BLOCK_SIZE,
  ) {
    this.hopMs = (this.blockSize / this.sampleRate) * 1000;
    this.integrationMs = this.hopMs * INTEGRATION_BLOCKS;
    this.window = new Float32Array(Math.max(WINDOW_SIZE, this.blockSize));
    this.floors = ALL_TONES.map(() => new RollingFloor(FLOOR_BLOCKS));
    this.integrators = ALL_TONES.map(() => new PowerIntegrator(INTEGRATION_BLOCKS));
  }

  /** Shift a new block into the sliding window. */
  private slide(block: Float32Array) {
    const size = this.window.length;
    const take = Math.min(block.length, size);
    this.window.copyWithin(0, take);
    this.window.set(block.subarray(block.length - take), size - take);
    this.windowFilled = Math.min(size, this.windowFilled + take);
  }


  private pick(group: "tens" | "units", margins: number[]): GroupPick {
    const values: number[] = [];
    for (let d = 0; d < DIGITS; d++) {
      let best = -Infinity;
      ALL_TONES.forEach((tone, i) => {
        // Band diversity: a digit only needs ONE of its two copies to survive.
        if (tone.group === group && tone.digit === d) {
          best = Math.max(best, margins[i] ?? -Infinity);
        }
      });
      values.push(best);
    }
    let digit = 0;
    let margin = -Infinity;
    values.forEach((m, d) => {
      if (m > margin) {
        margin = m;
        digit = d;
      }
    });
    const runnerUp = values
      .filter((_, d) => d !== digit)
      .reduce((a, b) => Math.max(a, b), -Infinity);
    const separation = margin - runnerUp;
    const ok = margin > DETECT_MARGIN_DB && separation > SEPARATION_DB;
    return { digit: ok ? digit : null, margin, separation, margins: values };
  }

  push(
    block: Float32Array,
    _now: number = Date.now(),
  ): { reading: SignalReading; beacon: string | null; detected: boolean } {
    this.slide(block);
    const analysis =
      this.windowFilled >= this.window.length
        ? this.window
        : this.window.subarray(this.window.length - this.windowFilled);
    const levels = ALL_TONES.map((tone, i) => {
      const power = goertzelPower(analysis, this.sampleRate, tone.frequency);
      return 10 * Math.log10(this.integrators[i]?.push(power) ?? power);
    });
    const floorValues = this.floors.map((f) => f.value);
    // Instantaneous, band-local noise reference: at most one digit tone per
    // group can be the signal, so the median across a band's twenty digit bins
    // is what the room sounds like right now. Using it alongside the rolling
    // floor means detection does not have to wait for the floor to warm up.
    const bandReference = (band: Band): number => {
      const values: number[] = [];
      ALL_TONES.forEach((tone, i) => {
        if (tone.band === band && tone.group !== "pilot") values.push(levels[i] ?? -120);
      });
      values.sort((a, b) => a - b);
      return values[Math.floor(values.length / 2)] ?? -120;
    };
    const references: Record<Band, number> = { low: bandReference("low"), high: bandReference("high") };
    const margins = levels.map(
      (db, i) => db - Math.max(floorValues[i] ?? -120, references[ALL_TONES[i]!.band]),
    );
    levels.forEach((db, i) => this.floors[i]?.push(db));


    let pilotMargin = -Infinity;
    ALL_TONES.forEach((tone, i) => {
      if (tone.group === "pilot") pilotMargin = Math.max(pilotMargin, margins[i] ?? -Infinity);
    });
    const pilotLocked = pilotMargin > PILOT_MARGIN_DB;

    const tens = this.pick("tens", margins);
    const units = this.pick("units", margins);

    const decision =
      pilotLocked && tens.digit !== null && units.digit !== null
        ? `${tens.digit}${units.digit}`
        : null;

    this.decisions.push(decision);
    if (this.decisions.length > VOTE_WINDOW) this.decisions.shift();

    const counts = new Map<string, number>();
    this.decisions.forEach((d) => {
      if (d) counts.set(d, (counts.get(d) ?? 0) + 1);
    });
    let candidate: string | null = null;
    let confirmations = 0;
    counts.forEach((count, value) => {
      if (count > confirmations) {
        confirmations = count;
        candidate = value;
      }
    });

    let fired: string | null = null;
    if (candidate && confirmations >= REQUIRED_CONFIRMATIONS && !this.locked) {
      this.locked = true;
      fired = candidate;
    }
    if (confirmations === 0) this.locked = false;

    const peakDb = levels.reduce((a, b) => Math.max(a, b), -Infinity);
    const sortedFloors = [...floorValues].sort((a, b) => a - b);
    const floorDb = sortedFloors[Math.floor(sortedFloors.length / 2)] ?? -120;
    const bestMargin = Math.max(tens.margin, units.margin, pilotMargin);
    // Proximity ruler: how far the *whole chord* stands above the room right
    // now. The pilot is always transmitted, so it is the stable reference;
    // the digit margins confirm it is really our signal and not a stray tone.
    const chordSnr = Math.min(
      pilotMargin,
      Math.max(tens.margin, -Infinity),
      Math.max(units.margin, -Infinity),
    );
    const snrDb = Number.isFinite(chordSnr) ? Math.round(chordSnr * 10) / 10 : 0;

    const reading: SignalReading = {
      strength: Math.max(0, Math.min(1, pilotMargin / 15)),
      confidence: Math.max(0, Math.min(1, Math.min(tens.separation, units.separation) / 10)),
      snrDb,

      frameProgress: Math.min(1, confirmations / REQUIRED_CONFIRMATIONS),
      confirmations,
      requiredConfirmations: REQUIRED_CONFIRMATIONS,
      candidate,
      pilotLocked,
      tensDigit: tens.digit,
      unitsDigit: units.digit,
      sampleRate: this.sampleRate,
      blockSize: this.blockSize,
      hopMs: this.hopMs,
      integrationMs: this.integrationMs,
      noiseFloorDb: floorDb,
      peakDb,
      confidenceDb: bestMargin,
      bins: ALL_TONES.map((tone, i) => ({
        group: tone.group,
        digit: tone.digit,
        band: tone.band,
        frequency: tone.frequency,
        db: levels[i] ?? -Infinity,
        floorDb: floorValues[i] ?? -120,
        marginDb: margins[i] ?? 0,
      })),
    };

    return { reading, beacon: fired, detected: pilotLocked };
  }

  reset() {
    this.decisions = [];
    this.locked = false;
  }
}

export class UltrasonicListener {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private sink: GainNode | null = null;
  private decoder: BeaconDecoder | null = null;

  constructor(private readonly handlers: ListenerHandlers) {}

  get running() {
    return this.ctx !== null;
  }

  /**
   * Forget the current lock and vote history so the next beacon value can be
   * picked up immediately — used when the server says the beacon just rotated.
   */
  resetDecoder() {
    this.decoder?.reset();
  }



  async start(): Promise<void> {
    if (this.ctx) return;
    const stream = await openMicrophone();
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) throw new Error("This browser cannot process audio.");

    const ctx = new Ctor();
    if (ctx.state === "suspended") await ctx.resume();
    const source = ctx.createMediaStreamSource(stream);
    const processor = ctx.createScriptProcessor(BLOCK_SIZE, 1, 1);
    // Silent sink: some browsers won't run the processor unless it is connected.
    const sink = ctx.createGain();
    sink.gain.value = 0;
    const decoder = new BeaconDecoder(ctx.sampleRate, BLOCK_SIZE);
    processor.onaudioprocess = (event) => {
      const { reading, beacon, detected } = decoder.push(
        event.inputBuffer.getChannelData(0),
      );
      this.handlers.onLevel?.(detected);
      this.handlers.onSignal?.(reading);
      if (beacon) this.handlers.onBeacon(beacon, reading.snrDb);
    };
    source.connect(processor);
    processor.connect(sink);
    sink.connect(ctx.destination);

    this.ctx = ctx;
    this.stream = stream;
    this.source = source;
    this.processor = processor;
    this.sink = sink;
    this.decoder = decoder;
  }

  stop() {
    if (this.processor) this.processor.onaudioprocess = null;
    this.processor?.disconnect();
    this.source?.disconnect();
    this.sink?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close();
    this.ctx = null;
    this.stream = null;
    this.processor = null;
    this.source = null;
    this.sink = null;
    this.decoder?.reset();
    this.decoder = null;
  }
}
