import { describe, expect, it } from "vitest";
import {
  BURST_MS,
  BeaconDecoder,
  REST_MS,
  chordFor,
  normaliseBeacon,
  toneFrequencies,
} from "./ultrasonic";

const SR = 48000;
const BLOCK = 1024;

/** Render what the emitter would play for a beacon, for `seconds` of audio. */
function renderBeacon(beacon: string, seconds: number, amplitude: number): Float32Array {
  const frequencies = chordFor(beacon);
  const total = Math.ceil(seconds * SR);
  const out = new Float32Array(total);
  const burst = Math.round((BURST_MS / 1000) * SR);
  const period = burst + Math.round((REST_MS / 1000) * SR);
  const ramp = 0.03 * SR;
  const per = amplitude / frequencies.length;
  for (let i = 0; i < total; i++) {
    const phase = i % period;
    if (phase >= burst) continue;
    const env = Math.min(1, Math.min(phase, burst - phase) / ramp);
    let v = 0;
    const t = i / SR;
    for (const f of frequencies) v += Math.sin(2 * Math.PI * f * t);
    out[i] = per * env * v;
  }
  return out;
}

function mulberry(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5;
  };
}

/** Babble (speech-band), hiss (white) and rumble (wind) mixed into the signal. */
function addNoise(signal: Float32Array, level: number, seed = 7): Float32Array {
  const rnd = mulberry(seed);
  const out = new Float32Array(signal.length);
  let lp = 0;
  let rumble = 0;
  for (let i = 0; i < signal.length; i++) {
    const white = rnd();
    lp = lp * 0.93 + white * 0.07; // voice-ish band
    rumble = rumble * 0.999 + white * 0.001; // wind
    const t = i / SR;
    const talkers =
      Math.sin(2 * Math.PI * 220 * t) * 0.4 + Math.sin(2 * Math.PI * 830 * t) * 0.3;
    out[i] = (signal[i] ?? 0) + level * (white * 0.3 + lp * 4 + rumble * 8 + talkers * 0.5);
  }
  return out;
}

/** Optional band damage: many phones roll off hard above ~17.6 kHz. */
function killHighBand(signal: Float32Array): Float32Array {
  const out = new Float32Array(signal.length);
  const rc = 1 / (2 * Math.PI * 17600);
  const dt = 1 / SR;
  const alpha = dt / (rc + dt);
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < signal.length; i++) {
    y1 += alpha * ((signal[i] ?? 0) - y1);
    y2 += alpha * (y1 - y2);
    out[i] = y2 * 4;
  }
  return out;
}

/** Returns the beacon and how many seconds of audio it took to decode. */
function decode(signal: Float32Array): { beacon: string | null; seconds: number } {
  const decoder = new BeaconDecoder(SR, BLOCK);
  for (let i = 0; i + BLOCK <= signal.length; i += BLOCK) {
    const { beacon } = decoder.push(signal.slice(i, i + BLOCK));
    if (beacon) return { beacon, seconds: (i + BLOCK) / SR };
  }
  return { beacon: null, seconds: signal.length / SR };
}

describe("chord encoding", () => {
  it("emits six distinct tones per beacon", () => {
    const chord = chordFor("47");
    expect(chord).toHaveLength(6);
    expect(new Set(chord).size).toBe(6);
  });

  it("maps each digit to its own frequency", () => {
    for (let d = 0; d < 10; d++) {
      const [low] = toneFrequencies("tens", d);
      const [low0] = toneFrequencies("tens", 0);
      expect(low - low0).toBe(d * 100);
    }
  });

  it("normalises beacon input", () => {
    expect(normaliseBeacon("07")).toBe("07");
    expect(normaliseBeacon("7")).toBeNull();
    expect(normaliseBeacon(null)).toBeNull();
  });
});

describe("decoding synthesised audio", () => {
  it("decodes a clean signal quickly", () => {
    const { beacon, seconds } = decode(renderBeacon("42", 4, 0.3));
    expect(beacon).toBe("42");
    expect(seconds).toBeLessThan(2.5);
  });

  it("decodes through room noise at several levels", () => {
    for (const level of [0.02, 0.05, 0.12]) {
      const signal = addNoise(renderBeacon("07", 6, 0.25), level);
      expect(decode(signal).beacon, `noise ${level}`).toBe("07");
    }
  });

  it("decodes a quiet, distant signal", () => {
    expect(decode(addNoise(renderBeacon("91", 8, 0.06), 0.02)).beacon).toBe("91");
  });

  it("still decodes when the phone filters out the high band", () => {
    expect(decode(addNoise(killHighBand(renderBeacon("58", 6, 0.3)), 0.02)).beacon).toBe("58");
  });

  it("does not invent a beacon from noise alone", () => {
    const rnd = mulberry(3);
    const noise = new Float32Array(SR * 6);
    for (let i = 0; i < noise.length; i++) noise[i] = rnd() * 0.2;
    expect(decode(addNoise(noise, 0.1, 11)).beacon).toBeNull();
  });
});
