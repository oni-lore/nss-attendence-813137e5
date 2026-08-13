/**
 * Ultrasonic data-over-sound link.
 *
 * The moderator's phone emits a short repeating frame of near-ultrasonic tones
 * that spells out the session's 2-digit beacon number. Student phones listen
 * with the microphone and decode it. The band is above most people's hearing,
 * does not pass through walls, and dies off after a few metres - so hearing the
 * beacon is itself proof of being in the room.
 *
 * Frame: [SYNC] d1 d2 [checksum]  (4 tones, ~1 second)
 * A phone-safe near-ultrasonic band is used because many mobile speakers and
 * microphones sharply filter frequencies above 18 kHz.
 */

export const SYMBOL_COUNT = 11; // digits 0-9 plus the sync marker
export const SYNC_SYMBOL = 10;
export const BASE_FREQ = 16000;
export const FREQ_STEP = 160;
export const TONE_MS = 180;
export const GAP_MS = 70;
export const SLOT_MS = TONE_MS + GAP_MS;
export const FRAME_SYMBOLS = 4;
/** Silence between frames: rests the speaker and helps the decoder resync. */
export const FRAME_REST_MS = 400;
/** Peak oscillator gain. Kept moderate so the driver is never hammered. */
export const EMIT_GAIN = 0.32;
/** Beacon length in digits. */
export const BEACON_DIGITS = 2;

export function symbolFrequency(symbol: number): number {
  return BASE_FREQ + symbol * FREQ_STEP;
}

export const ALL_FREQUENCIES = Array.from({ length: SYMBOL_COUNT }, (_, i) =>
  symbolFrequency(i),
);

export function checksumOf(code: string): number {
  let sum = 0;
  for (const ch of code) sum += Number(ch);
  return sum % 10;
}

export function frameFor(beacon: string): number[] {
  const digits = beacon.split("").map(Number);
  return [SYNC_SYMBOL, ...digits, checksumOf(beacon)];
}


/* ------------------------------------------------------------------ */
/* Emitter (moderator device)                                          */
/* ------------------------------------------------------------------ */

export class UltrasonicEmitter {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextSlotTime = 0;
  private queue: number[] = [];

  constructor(private readonly getBeacon: () => string | null) {}

  get running() {
    return this.ctx !== null;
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

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(BASE_FREQ, ctx.currentTime);
    gain.gain.setValueAtTime(0, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();

    this.ctx = ctx;
    this.osc = osc;
    this.gain = gain;
    this.nextSlotTime = ctx.currentTime + 0.1;
    this.queue = [];
    this.timer = setInterval(() => this.schedule(), 200);
    this.schedule();
  }

  private schedule() {
    const ctx = this.ctx;
    const osc = this.osc;
    const gain = this.gain;
    if (!ctx || !osc || !gain) return;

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
      // Gentle exponential-ish ramps: no hard edges into the speaker driver.
      osc.frequency.setValueAtTime(symbolFrequency(symbol), t);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(EMIT_GAIN, t + 0.02);
      gain.gain.setValueAtTime(EMIT_GAIN, t + tone - 0.02);
      gain.gain.linearRampToValueAtTime(0, t + tone);
      // Rest the speaker after each complete frame.
      const rest = this.queue.length === 0 ? FRAME_REST_MS / 1000 : 0;
      this.nextSlotTime = t + SLOT_MS / 1000 + rest;
    }
  }


  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    try {
      this.osc?.stop();
    } catch {
      /* already stopped */
    }
    this.osc?.disconnect();
    this.gain?.disconnect();
    void this.ctx?.close();
    this.ctx = null;
    this.osc = null;
    this.gain = null;
    this.queue = [];
  }
}

/* ------------------------------------------------------------------ */
/* Listener (student device)                                           */
/* ------------------------------------------------------------------ */

const SAMPLE_INTERVAL_MS = 20;
const DETECT_MARGIN_DB = 5;
const MAX_SAMPLES = 500;
/** How many matching frames confirm a beacon (they need not be consecutive). */
export const REQUIRED_CONFIRMATIONS = 2;
/** A candidate beacon stays valid this long while waiting for confirmation. */
const VOTE_TTL_MS = 20000;
/** Per-tick decay of the displayed frame progress, so it eases down instead of snapping to 0. */
const PROGRESS_DECAY = 0.992;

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
  frequency: number;
  bin: number;
  db: number;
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
  fftSize: number;
  binHz: number;
  noiseFloorDb: number;
  peakDb: number;
  confidenceDb: number;
  bins: ToneBinReading[];
  recentSymbols: number[];
}

export class UltrasonicListener {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private samples: Sample[] = [];
  private freqData: Float32Array<ArrayBuffer> | null = null;
  /** Banked votes per candidate beacon — never reset by a noisy frame. */
  private votes = new Map<string, { count: number; last: number }>();
  private heldProgress = 0;




  constructor(private readonly handlers: ListenerHandlers) {}

  get running() {
    return this.ctx !== null;
  }

  async start(): Promise<void> {
    if (this.ctx) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("This browser cannot use the microphone.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) throw new Error("This browser cannot process audio.");

    const ctx = new Ctor();
    if (ctx.state === "suspended") await ctx.resume();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    // Keep the analysis window shorter than the silent separator. At 44.1/48
    // kHz this is about 43-46 ms, while still clearly separating 150 Hz tones.
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0;
    source.connect(analyser);

    this.ctx = ctx;
    this.stream = stream;
    this.analyser = analyser;
    this.freqData = new Float32Array(analyser.frequencyBinCount);
    this.samples = [];
    this.timer = setInterval(() => this.sample(), SAMPLE_INTERVAL_MS);
  }

  private sample() {
    const ctx = this.ctx;
    const analyser = this.analyser;
    const data = this.freqData;
    if (!ctx || !analyser || !data) return;

    analyser.getFloatFrequencyData(data);
    const binHz = ctx.sampleRate / analyser.fftSize;

    const magnitudes = ALL_FREQUENCIES.map((freq) => {
      const centre = Math.round(freq / binHz);
      let peak = -Infinity;
      for (let b = centre - 2; b <= centre + 2; b++) {
        const v = data[b];
        if (v !== undefined && v > peak) peak = v;
      }
      return peak;
    });

    // Compare both the surrounding symbols and the runner-up. Requiring the
    // winning frequency to stand alone rejects broadband hiss and voice.
    const sorted = [...magnitudes].sort((a, b) => a - b);
    const floor = sorted[Math.floor(sorted.length / 2)] ?? -120;

    let best = -Infinity;
    let bestSymbol: Sample = null;
    magnitudes.forEach((m, i) => {
      if (m > best) {
        best = m;
        bestSymbol = i;
      }
    });

    const descending = [...magnitudes].sort((a, b) => b - a);
    const runnerUp = descending[1] ?? -120;
    const confidenceDb = Math.min(best - floor, best - runnerUp);
    const detected = confidenceDb > DETECT_MARGIN_DB && best > -105;
    this.handlers.onLevel?.(detected);
    this.samples.push(detected ? bestSymbol : null);
    if (this.samples.length > MAX_SAMPLES) this.samples.shift();

    const now = Date.now();
    // Drop only stale candidates; a noisy frame never wipes banked progress.
    this.votes.forEach((v, key) => {
      if (now - v.last > VOTE_TTL_MS) this.votes.delete(key);
    });

    const decoded = decodeFrame(this.samples);
    let fired = false;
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
        fired = true;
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

    // Progress is held at its best recent value and eased down, never reset.
    const live = decoded ? 1 : frameProgressFor(this.samples);
    this.heldProgress = Math.max(live, this.heldProgress * PROGRESS_DECAY);

    this.handlers.onSignal?.({
      strength: Math.max(0, Math.min(1, (best + 105) / 48)),
      confidence: Math.max(0, Math.min(1, confidenceDb / 16)),
      symbol: detected ? bestSymbol : null,
      frameProgress: this.heldProgress,
      confirmations,
      requiredConfirmations: REQUIRED_CONFIRMATIONS,
      candidate,
      sampleRate: ctx.sampleRate,
      fftSize: analyser.fftSize,
      binHz,
      noiseFloorDb: floor,
      peakDb: best,
      confidenceDb,
      bins: ALL_FREQUENCIES.map((frequency, symbol) => ({
        symbol,
        frequency,
        bin: Math.round(frequency / binHz),
        db: magnitudes[symbol] ?? -Infinity,
      })),
      recentSymbols: symbolRuns(this.samples).slice(-FRAME_SYMBOLS * 2),
    });

    if (fired && decoded) this.handlers.onBeacon(decoded.beacon);
  }


  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.analyser?.disconnect();
    void this.ctx?.close();
    this.ctx = null;
    this.stream = null;
    this.analyser = null;
    this.freqData = null;
    this.samples = [];
    this.votes.clear();
    this.heldProgress = 0;
  }
}


interface Run {
  symbol: number;
  /** Index of the last sample belonging to this tone. */
  end: number;
}

/** Group readings into tones while tolerating one-tick mobile mic dropouts. */
function symbolRunsDetailed(samples: Sample[]): Run[] {
  const minRun = Math.max(2, Math.floor(TONE_MS / SAMPLE_INTERVAL_MS / 2));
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

  samples.forEach((s, index) => {
    if (s === null) {
      silentTicks += 1;
      if (silentTicks >= 2) flush();
    } else {
      silentTicks = 0;
      current.push(s);
      currentEnd = index;
    }
  });
  flush();
  return runs;
}

function symbolRuns(samples: Sample[]): number[] {
  return symbolRunsDetailed(samples).map((r) => r.symbol);
}

function frameProgressFor(samples: Sample[]): number {
  const runs = symbolRuns(samples);
  const syncIndex = runs.lastIndexOf(SYNC_SYMBOL);
  if (syncIndex < 0) return 0;
  return Math.min(1, (runs.length - syncIndex) / FRAME_SYMBOLS);
}

/** Decode the most recent complete frame, reporting where it ended. */
export function decodeFrame(
  samples: Sample[],
): { beacon: string; endIndex: number } | null {
  const runs = symbolRunsDetailed(samples);

  for (let i = runs.length - FRAME_SYMBOLS; i >= 0; i--) {
    if (runs[i]?.symbol !== SYNC_SYMBOL) continue;
    const body = runs.slice(i + 1, i + FRAME_SYMBOLS);
    if (body.length !== FRAME_SYMBOLS - 1) continue;
    if (body.some((r) => r.symbol > 9)) continue;
    const digits = body.slice(0, BEACON_DIGITS).map((r) => r.symbol);
    const last = body[BEACON_DIGITS];
    if (last === undefined) continue;
    const beacon = digits.join("");
    if (checksumOf(beacon) === last.symbol) {
      return { beacon, endIndex: last.end };
    }
  }
  return null;
}

export function decodeSamples(samples: Sample[]): string | null {
  return decodeFrame(samples)?.beacon ?? null;
}


