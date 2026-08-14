import { sensors } from "@/lib/sensors";

/**
 * Ultrasonic data-over-sound link.
 *
 * The faculty phone emits a short repeating frame of near-ultrasonic tones that
 * spells out the session's 2-digit beacon number. Student phones listen with
 * the microphone and decode it. Hearing the beacon is itself proof of being in
 * the room: the band does not pass through walls and dies off after a few metres.
 *
 * Design choices that make this work on cheap phones in a noisy room:
 *  - Only 5 tones (4 data + sync), spaced 400 Hz apart, so a tone never has to
 *    beat a close neighbour.
 *  - Every symbol is emitted in TWO bands at once (low ~15.8-17.4 kHz and high
 *    ~18.2-19.8 kHz). Phones that filter one band still decode the other.
 *  - Detection is per-tone adaptive: each frequency is compared against its own
 *    rolling noise floor, which cancels device frequency response and steady hum.
 *  - Goertzel filters on the raw microphone samples instead of generic FFT bins.
 *
 * Frame: [SYNC] s1 s2 s3 s4 [checksum]  (6 slots, ~1.8 s) where s1..s4 are the
 * beacon number 0-99 written in base 4.
 */

export const DATA_SYMBOLS = 4; // symbols 0..3
export const SYMBOL_COUNT = 5; // plus the sync marker
export const SYNC_SYMBOL = 4;

export const LOW_BASE_FREQ = 15800;
export const HIGH_BASE_FREQ = 18200;
export const FREQ_STEP = 400;

export const TONE_MS = 220;
export const GAP_MS = 80;
export const SLOT_MS = TONE_MS + GAP_MS;
/** SYNC + 4 base-4 symbols + checksum. */
export const FRAME_SYMBOLS = 6;
/** Silence between frames: rests the speaker and helps the decoder resync. */
export const FRAME_REST_MS = 400;
/** Peak combined oscillator gain. Kept moderate so the driver is never hammered. */
export const EMIT_GAIN = 0.34;
/** Multiplier applied when the faculty turns on "boost" for a rough room. */
export const BOOST_MULTIPLIER = 2.1;
/** Beacon length in digits. */
export const BEACON_DIGITS = 2;
/** Base-4 symbols carrying the beacon. */
export const BEACON_SYMBOLS = 4;

export function symbolFrequencies(symbol: number): [number, number] {
  return [
    LOW_BASE_FREQ + symbol * FREQ_STEP,
    HIGH_BASE_FREQ + symbol * FREQ_STEP,
  ];
}

export const ALL_FREQUENCIES: { symbol: number; frequency: number; band: "low" | "high" }[] =
  Array.from({ length: SYMBOL_COUNT }, (_, symbol) => {
    const [low, high] = symbolFrequencies(symbol);
    return [
      { symbol, frequency: low, band: "low" as const },
      { symbol, frequency: high, band: "high" as const },
    ];
  }).flat();

/** Beacon "07" -> [0, 0, 1, 3] (base 4, most significant first). */
export function symbolsForBeacon(beacon: string): number[] {
  let value = Number(beacon);
  if (!Number.isFinite(value)) value = 0;
  value = ((Math.round(value) % 100) + 100) % 100;
  const out: number[] = [];
  for (let i = BEACON_SYMBOLS - 1; i >= 0; i--) {
    out[i] = value % DATA_SYMBOLS;
    value = Math.floor(value / DATA_SYMBOLS);
  }
  return out;
}

export function beaconForSymbols(symbols: number[]): string {
  const value = symbols.reduce((acc, s) => acc * DATA_SYMBOLS + s, 0) % 100;
  return String(value).padStart(BEACON_DIGITS, "0");
}

export function checksumOf(symbols: number[]): number {
  return symbols.reduce((a, b) => a + b, 0) % DATA_SYMBOLS;
}

export function frameFor(beacon: string): number[] {
  const symbols = symbolsForBeacon(beacon);
  return [SYNC_SYMBOL, ...symbols, checksumOf(symbols)];
}

/* ------------------------------------------------------------------ */
/* Emitter (faculty device)                                            */
/* ------------------------------------------------------------------ */

export class UltrasonicEmitter {
  private ctx: AudioContext | null = null;
  private oscLow: OscillatorNode | null = null;
  private oscHigh: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextSlotTime = 0;
  private queue: number[] = [];
  private boost = false;

  constructor(private readonly getBeacon: () => string | null) {}

  get running() {
    return this.ctx !== null;
  }

  setBoost(on: boolean) {
    this.boost = on;
  }

  private get peakGain() {
    // Two oscillators sum into one gain node, so halve to keep the peak safe.
    return (EMIT_GAIN * (this.boost ? BOOST_MULTIPLIER : 1)) / 2;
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

    const [low, high] = symbolFrequencies(SYNC_SYMBOL);
    const oscLow = ctx.createOscillator();
    const oscHigh = ctx.createOscillator();
    oscLow.type = "sine";
    oscHigh.type = "sine";
    oscLow.frequency.setValueAtTime(low, ctx.currentTime);
    oscHigh.frequency.setValueAtTime(high, ctx.currentTime);
    oscLow.connect(gain);
    oscHigh.connect(gain);
    oscLow.start();
    oscHigh.start();

    this.ctx = ctx;
    this.oscLow = oscLow;
    this.oscHigh = oscHigh;
    this.gain = gain;
    this.nextSlotTime = ctx.currentTime + 0.1;
    this.queue = [];
    this.timer = setInterval(() => this.schedule(), 200);
    this.schedule();
  }

  private schedule() {
    const ctx = this.ctx;
    const oscLow = this.oscLow;
    const oscHigh = this.oscHigh;
    const gain = this.gain;
    if (!ctx || !oscLow || !oscHigh || !gain) return;

    const horizon = ctx.currentTime + 1.0;
    while (this.nextSlotTime < horizon) {
      if (this.queue.length === 0) {
        const beacon = this.getBeacon();
        if (!beacon || beacon.length !== BEACON_DIGITS) {
          this.nextSlotTime = Math.max(this.nextSlotTime, ctx.currentTime) + 0.2;
          return;
        }
        this.queue = frameFor(beacon);
      }
      const symbol = this.queue.shift();
      if (symbol === undefined) continue;
      const t = Math.max(this.nextSlotTime, ctx.currentTime + 0.02);
      const tone = TONE_MS / 1000;
      const [low, high] = symbolFrequencies(symbol);
      oscLow.frequency.setValueAtTime(low, t);
      oscHigh.frequency.setValueAtTime(high, t);
      // Gentle ramps: no hard edges into the speaker driver.
      const peak = this.peakGain;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.02);
      gain.gain.setValueAtTime(peak, t + tone - 0.02);
      gain.gain.linearRampToValueAtTime(0, t + tone);
      // Rest the speaker after each complete frame.
      const rest = this.queue.length === 0 ? FRAME_REST_MS / 1000 : 0;
      this.nextSlotTime = t + SLOT_MS / 1000 + rest;
    }
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const osc of [this.oscLow, this.oscHigh]) {
      try {
        osc?.stop();
      } catch {
        /* already stopped */
      }
      osc?.disconnect();
    }
    this.gain?.disconnect();
    void this.ctx?.close();
    this.ctx = null;
    this.oscLow = null;
    this.oscHigh = null;
    this.gain = null;
    this.queue = [];
  }
}

/* ------------------------------------------------------------------ */
/* Signal processing                                                   */
/* ------------------------------------------------------------------ */

/** Goertzel power of one frequency in a block, returned in dB. */
export function goertzelDb(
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
  const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  return 10 * Math.log10(Math.max(power, 1e-20) / n);
}

/** Rolling per-frequency noise floor (median of recent observations). */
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
    // 40th percentile: biased low so a persistent tone can't lift its own floor.
    return sorted[Math.floor(sorted.length * 0.4)] ?? -120;
  }
}

/* ------------------------------------------------------------------ */
/* Listener (student device)                                           */
/* ------------------------------------------------------------------ */

const BLOCK_SIZE = 1024;
/** A tone must beat its own rolling floor by this much. */
const DETECT_MARGIN_DB = 6;
/** ...and beat the next best symbol by this much. */
const SEPARATION_DB = 2.5;
const MAX_SAMPLES = 600;
/** How many matching frames confirm a beacon (they need not be consecutive). */
export const REQUIRED_CONFIRMATIONS = 2;
/** A candidate beacon stays valid this long while waiting for confirmation. */
const VOTE_TTL_MS = 25000;
/** Per-tick decay of the displayed frame progress, so it eases down gently. */
const PROGRESS_DECAY = 0.995;

type Sample = number | null;

export interface ListenerHandlers {
  /** Fires once the same 2-digit beacon decodes on two frames within the vote window. */
  onBeacon: (beacon: string) => void;
  onLevel?: (heardTone: boolean) => void;
  onSignal?: (signal: SignalReading) => void;
  onError?: (message: string) => void;
}

export interface ToneBinReading {
  symbol: number;
  band: "low" | "high";
  frequency: number;
  db: number;
  floorDb: number;
  marginDb: number;
}

export interface SignalReading {
  strength: number;
  confidence: number;
  symbol: number | null;
  frameProgress: number;
  /** Matching frames banked so far for the leading candidate. */
  confirmations: number;
  requiredConfirmations: number;
  candidate: string | null;
  /** Live diagnostics for the debug panel. */
  sampleRate: number;
  blockSize: number;
  hopMs: number;
  noiseFloorDb: number;
  peakDb: number;
  confidenceDb: number;
  bins: ToneBinReading[];
  recentSymbols: number[];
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

/**
 * Pure decoder: feed it blocks of microphone samples, it returns telemetry and
 * fires a beacon once enough frames agree. Kept free of Web Audio so it can be
 * exercised directly by tests with synthesised, noisy audio.
 */
export class BeaconDecoder {
  private samples: Sample[] = [];
  private floors: RollingFloor[];
  /** Banked votes per candidate beacon — never reset by a noisy frame. */
  private votes = new Map<string, { count: number; last: number }>();
  private heldProgress = 0;
  readonly hopMs: number;

  constructor(
    private readonly sampleRate: number,
    private readonly blockSize: number = BLOCK_SIZE,
  ) {
    this.hopMs = (this.blockSize / this.sampleRate) * 1000;
    this.floors = ALL_FREQUENCIES.map(
      () => new RollingFloor(Math.max(8, Math.round(2000 / this.hopMs))),
    );
  }

  push(
    block: Float32Array,
    now: number = Date.now(),
  ): { reading: SignalReading; beacon: string | null; detected: boolean } {
    const levels = ALL_FREQUENCIES.map((tone) =>
      goertzelDb(block, this.sampleRate, tone.frequency),
    );
    const floorValues = this.floors.map((f) => f.value);
    const margins = levels.map((db, i) => db - (floorValues[i] ?? -120));

    // Band diversity: a symbol only needs ONE of its two bands to come through.
    const symbolMargins = Array.from({ length: SYMBOL_COUNT }, (_, symbol) => {
      let best = -Infinity;
      ALL_FREQUENCIES.forEach((tone, i) => {
        if (tone.symbol === symbol) best = Math.max(best, margins[i] ?? -Infinity);
      });
      return best;
    });

    let bestSymbol = 0;
    let bestMargin = -Infinity;
    symbolMargins.forEach((m, s) => {
      if (m > bestMargin) {
        bestMargin = m;
        bestSymbol = s;
      }
    });
    const runnerUp = symbolMargins
      .filter((_, s) => s !== bestSymbol)
      .reduce((a, b) => Math.max(a, b), -Infinity);

    const detected =
      bestMargin > DETECT_MARGIN_DB && bestMargin - runnerUp > SEPARATION_DB;

    // Every tone updates its own floor. The 40th-percentile estimate stays low
    // even while that tone is active, since each tone is only on ~1/6 of the
    // time, and it keeps the reference honest for all symbols alike.
    levels.forEach((db, i) => this.floors[i]?.push(db));

    this.samples.push(detected ? bestSymbol : null);
    if (this.samples.length > MAX_SAMPLES) this.samples.shift();

    // Drop only stale candidates; a noisy frame never wipes banked progress.
    this.votes.forEach((v, key) => {
      if (now - v.last > VOTE_TTL_MS) this.votes.delete(key);
    });

    const decoded = decodeFrame(this.samples, this.hopMs);
    let fired: string | null = null;
    if (decoded) {
      const entry = this.votes.get(decoded.beacon) ?? { count: 0, last: now };
      entry.count += 1;
      entry.last = now;
      this.votes.set(decoded.beacon, entry);
      // Consume only the samples belonging to the decoded frame, so a partially
      // received next frame keeps its progress instead of restarting.
      this.samples = this.samples.slice(decoded.endIndex + 1);
      if (entry.count >= REQUIRED_CONFIRMATIONS) {
        this.votes.clear();
        this.heldProgress = 1;
        fired = decoded.beacon;
      }
    }

    let candidate: string | null = null;
    let confirmations = 0;
    this.votes.forEach((v, key) => {
      if (v.count > confirmations) {
        confirmations = v.count;
        candidate = key;
      }
    });

    const live = decoded ? 1 : frameProgressFor(this.samples, this.hopMs);
    this.heldProgress = Math.max(live, this.heldProgress * PROGRESS_DECAY);

    const peakDb = levels.reduce((a, b) => Math.max(a, b), -Infinity);
    const sortedFloors = [...floorValues].sort((a, b) => a - b);
    const floorDb = sortedFloors[Math.floor(sortedFloors.length / 2)] ?? -120;

    const reading: SignalReading = {
      strength: Math.max(0, Math.min(1, bestMargin / 18)),
      confidence: Math.max(0, Math.min(1, (bestMargin - runnerUp) / 12)),
      symbol: detected ? bestSymbol : null,
      frameProgress: this.heldProgress,
      confirmations,
      requiredConfirmations: REQUIRED_CONFIRMATIONS,
      candidate,
      sampleRate: this.sampleRate,
      blockSize: this.blockSize,
      hopMs: this.hopMs,
      noiseFloorDb: floorDb,
      peakDb,
      confidenceDb: bestMargin,
      bins: ALL_FREQUENCIES.map((tone, i) => ({
        symbol: tone.symbol,
        band: tone.band,
        frequency: tone.frequency,
        db: levels[i] ?? -Infinity,
        floorDb: floorValues[i] ?? -120,
        marginDb: margins[i] ?? 0,
      })),
      recentSymbols: symbolRuns(this.samples, this.hopMs).slice(-FRAME_SYMBOLS * 2),
    };

    return { reading, beacon: fired, detected };
  }

  reset() {
    this.samples = [];
    this.votes.clear();
    this.heldProgress = 0;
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
      if (beacon) this.handlers.onBeacon(beacon);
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


interface Run {
  symbol: number;
  /** Index of the last sample belonging to this tone. */
  end: number;
}

/** Group readings into tones while tolerating short mobile mic dropouts. */
function symbolRunsDetailed(samples: Sample[], hopMs: number): Run[] {
  const minRun = Math.max(2, Math.floor(TONE_MS / hopMs / 2));
  // Two silent hops end a tone. The 80 ms inter-tone gap is ~3-4 hops, so
  // repeated symbols still split into separate runs, while a single dropped
  // hop inside a tone is tolerated.
  const maxDropout = 2;
  const runs: Run[] = [];
  let current: number[] = [];
  let currentEnd = -1;
  let silentTicks = 0;

  const flush = () => {
    if (current.length >= minRun) {
      const counts = new Map<number, number>();
      for (const s of current) counts.set(s, (counts.get(s) ?? 0) + 1);
      const firstSymbol = current[0];
      if (firstSymbol !== undefined) {
        let winner = firstSymbol;
        let bestCount = 0;
        counts.forEach((count, symbol) => {
          if (count > bestCount) {
            bestCount = count;
            winner = symbol;
          }
        });
        runs.push({ symbol: winner, end: currentEnd });
      }
    }
    current = [];
  };

  // Despeckle: a symbol seen for a single hop is noise, not a tone.
  const clean: Sample[] = samples.map((s, i) =>
    s !== null && (s === samples[i - 1] || s === samples[i + 1]) ? s : null,
  );

  clean.forEach((s, index) => {
    if (s === null) {
      silentTicks += 1;
      if (silentTicks >= maxDropout) flush();
    } else {
      // A change of symbol also ends the previous tone.
      if (current.length > 0 && current[current.length - 1] !== s) flush();
      silentTicks = 0;
      current.push(s);
      currentEnd = index;
    }
  });
  flush();
  return runs;
}

function symbolRuns(samples: Sample[], hopMs: number): number[] {
  return symbolRunsDetailed(samples, hopMs).map((r) => r.symbol);
}

function frameProgressFor(samples: Sample[], hopMs: number): number {
  const runs = symbolRuns(samples, hopMs);
  const syncIndex = runs.lastIndexOf(SYNC_SYMBOL);
  if (syncIndex < 0) return 0;
  return Math.min(1, (runs.length - syncIndex) / FRAME_SYMBOLS);
}

/** Decode the most recent complete frame, reporting where it ended. */
export function decodeFrame(
  samples: Sample[],
  hopMs = (BLOCK_SIZE / 48000) * 1000,
): { beacon: string; endIndex: number } | null {
  const runs = symbolRunsDetailed(samples, hopMs);

  for (let i = runs.length - FRAME_SYMBOLS; i >= 0; i--) {
    if (runs[i]?.symbol !== SYNC_SYMBOL) continue;
    const body = runs.slice(i + 1, i + FRAME_SYMBOLS);
    if (body.length !== FRAME_SYMBOLS - 1) continue;
    if (body.some((r) => r.symbol >= DATA_SYMBOLS)) continue;
    const symbols = body.slice(0, BEACON_SYMBOLS).map((r) => r.symbol);
    const last = body[BEACON_SYMBOLS];
    if (last === undefined) continue;
    if (checksumOf(symbols) === last.symbol) {
      return { beacon: beaconForSymbols(symbols), endIndex: last.end };
    }
  }
  return null;
}

export function decodeSamples(samples: Sample[], hopMs?: number): string | null {
  return decodeFrame(samples, hopMs)?.beacon ?? null;
}
