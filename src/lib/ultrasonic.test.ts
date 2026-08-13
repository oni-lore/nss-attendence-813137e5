import { describe, expect, it } from "vitest";
import {
  BEACON_DIGITS,
  BeaconDecoder,
  FRAME_REST_MS,
  GAP_MS,
  SLOT_MS,
  TONE_MS,
  beaconForSymbols,
  frameFor,
  symbolFrequencies,
  symbolsForBeacon,
} from "./ultrasonic";

const SR = 48000;
const BLOCK = 1024;

/** Render what the emitter would play for a beacon, repeated `frames` times. */
function renderBeacon(beacon: string, frames: number, amplitude: number): Float32Array {
  const frame = frameFor(beacon);
  const frameMs = frame.length * SLOT_MS + FRAME_REST_MS;
  const total = Math.ceil((frames * frameMs * SR) / 1000);
  const out = new Float32Array(total);
  let cursor = 0;
  for (let f = 0; f < frames; f++) {
    for (const symbol of frame) {
      const [low, high] = symbolFrequencies(symbol);
      const toneLen = Math.round((TONE_MS / 1000) * SR);
      for (let i = 0; i < toneLen; i++) {
        const t = (cursor + i) / SR;
        // Soft ramp in/out, matching the emitter envelope.
        const ramp = Math.min(1, Math.min(i, toneLen - i) / (0.02 * SR));
        out[cursor + i] =
          (amplitude / 2) *
          ramp *
          (Math.sin(2 * Math.PI * low * t) + Math.sin(2 * Math.PI * high * t));
      }
      cursor += Math.round((SLOT_MS / 1000) * SR);
    }
    cursor += Math.round((FRAME_REST_MS / 1000) * SR);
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
    out[i] =
      (signal[i] ?? 0) +
      level * (white * 0.35 + lp * 6 + rumble * 40 + talkers * 0.25);
  }
  return out;
}

/** Optional band damage: many phones roll off hard above ~18 kHz. */
function killHighBand(signal: Float32Array): Float32Array {
  // Simple 2-pole low-pass around 18 kHz.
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

function decode(signal: Float32Array): string | null {
  const decoder = new BeaconDecoder(SR, BLOCK);
  let now = 0;
  for (let i = 0; i + BLOCK <= signal.length; i += BLOCK) {
    now += (BLOCK / SR) * 1000;
    const { beacon } = decoder.push(signal.slice(i, i + BLOCK), now);
    if (beacon) return beacon;
  }
  return null;
}

describe("beacon encoding", () => {
  it("round-trips every beacon value", () => {
    for (let n = 0; n < 100; n++) {
      const beacon = String(n).padStart(BEACON_DIGITS, "0");
      expect(beaconForSymbols(symbolsForBeacon(beacon))).toBe(beacon);
    }
  });

  it("builds a sync-led frame", () => {
    expect(frameFor("07")).toHaveLength(6);
    expect(GAP_MS).toBeGreaterThan(0);
  });
});

describe("decoding synthesised audio", () => {
  it("decodes a clean signal", () => {
    expect(decode(renderBeacon("42", 4, 0.3))).toBe("42");
  });

  it("decodes through room noise at several levels", () => {
    for (const level of [0.02, 0.05, 0.12]) {
      const signal = addNoise(renderBeacon("07", 5, 0.25), level);
      expect(decode(signal), `noise ${level}`).toBe("07");
    }
  });

  it("decodes a quiet, distant signal", () => {
    expect(decode(addNoise(renderBeacon("91", 6, 0.03), 0.02))).toBe("91");
  });

  it("still decodes when the phone filters out the high band", () => {
    expect(decode(addNoise(killHighBand(renderBeacon("58", 5, 0.3)), 0.02))).toBe("58");
  });

  it("does not invent a beacon from noise alone", () => {
    const rnd = mulberry(3);
    const noise = new Float32Array(SR * 6);
    for (let i = 0; i < noise.length; i++) noise[i] = rnd() * 0.2;
    expect(decode(addNoise(noise, 0.1, 11))).toBeNull();
  });
});
