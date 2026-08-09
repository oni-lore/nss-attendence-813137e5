/**
 * Ultrasonic data-over-sound link.
 *
 * The moderator's phone emits a repeating frame of near-ultrasonic tones
 * (18.2 - 19.5 kHz) that spells out the current 6-digit session code.
 * Student phones listen with the microphone and decode it. The band is above
 * most people's hearing, does not pass through walls, and dies off after a few
 * metres - so hearing the code is itself proof of being in the room.
 *
 * Frame: [SYNC] d1 d2 d3 d4 d5 d6 [checksum]
 * Each symbol is a 110 ms tone followed by a 45 ms silent gap.
 */

export const SYMBOL_COUNT = 11; // digits 0-9 plus the sync marker
export const SYNC_SYMBOL = 10;
export const BASE_FREQ = 18200;
export const FREQ_STEP = 130;
export const TONE_MS = 130;
export const GAP_MS = 80;
export const SLOT_MS = TONE_MS + GAP_MS;
export const FRAME_SYMBOLS = 8;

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

export function frameFor(code: string): number[] {
  const digits = code.split("").map(Number);
  return [SYNC_SYMBOL, ...digits, checksumOf(code)];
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

  constructor(private readonly getCode: () => string | null) {}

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
        const code = this.getCode();
        if (!code || code.length !== 6) {
          this.nextSlotTime = Math.max(this.nextSlotTime, ctx.currentTime) + 0.2;
          return;
        }
        this.queue = frameFor(code);
      }
      const symbol = this.queue.shift();
      if (symbol === undefined) continue;
      const t = Math.max(this.nextSlotTime, ctx.currentTime + 0.02);
      const tone = TONE_MS / 1000;
      osc.frequency.setValueAtTime(symbolFrequency(symbol), t);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.35, t + 0.006);
      gain.gain.setValueAtTime(0.35, t + tone - 0.006);
      gain.gain.linearRampToValueAtTime(0, t + tone);
      this.nextSlotTime = t + SLOT_MS / 1000;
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

const SAMPLE_INTERVAL_MS = 15;
const DETECT_MARGIN_DB = 8;
const MAX_SAMPLES = 400;

type Sample = number | null;

export interface ListenerHandlers {
  onCode: (code: string) => void;
  onLevel?: (heardTone: boolean) => void;
  onError?: (message: string) => void;
}

export class UltrasonicListener {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private samples: Sample[] = [];
  private freqData: Float32Array<ArrayBuffer> | null = null;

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
    // A short FFT window is essential here. The previous 8192-sample window
    // lasted longer than a complete tone slot on mobile, smearing tones across
    // the silent gaps and making separate symbols impossible to decode.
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

    // Noise floor: the median across our own tone slots.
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

    const detected = best - floor > DETECT_MARGIN_DB && best > -105;
    this.handlers.onLevel?.(detected);
    this.samples.push(detected ? bestSymbol : null);
    if (this.samples.length > MAX_SAMPLES) this.samples.shift();

    const code = decodeSamples(this.samples);
    if (code) {
      this.samples = [];
      this.handlers.onCode(code);
    }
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
  }
}

/** Group the raw per-tick symbol readings into runs separated by silent gaps. */
export function decodeSamples(samples: Sample[]): string | null {
  const minRun = Math.max(2, Math.floor(TONE_MS / SAMPLE_INTERVAL_MS / 2));
  const runs: number[] = [];
  let current: number[] = [];

  const flush = () => {
    if (current.length >= minRun) {
      const counts = new Map<number, number>();
      for (const s of current) counts.set(s, (counts.get(s) ?? 0) + 1);
      const firstSymbol = current[0];
      if (firstSymbol === undefined) {
        current = [];
        return;
      }
      let winner = firstSymbol;
      let bestCount = 0;
      counts.forEach((count, symbol) => {
        if (count > bestCount) {
          bestCount = count;
          winner = symbol;
        }
      });
      runs.push(winner);
    }
    current = [];
  };

  for (const s of samples) {
    if (s === null) flush();
    else current.push(s);
  }
  flush();

  // Find the most recent complete frame.
  for (let i = runs.length - FRAME_SYMBOLS; i >= 0; i--) {
    if (runs[i] !== SYNC_SYMBOL) continue;
    const body = runs.slice(i + 1, i + FRAME_SYMBOLS);
    if (body.length !== FRAME_SYMBOLS - 1) continue;
    if (body.some((s) => s === undefined || s > 9)) continue;
    const digits = body.slice(0, 6);
    const checksum = body[6];
    if (checksum === undefined) continue;
    const code = digits.join("");
    if (checksumOf(code) === checksum) return code;
  }
  return null;
}
