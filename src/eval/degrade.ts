import type { Audio } from '../core/analysis.ts';

/** How a clean recording is made to sound like one taken with a phone in a room. */
export interface Degradation {
  /** High-pass corner in Hz: a small microphone and its wind filter lose the low bass. */
  readonly highPassHz: number;
  /** Share of the output that is room reverberation, 0–1. */
  readonly reverbMix: number;
  /** Seconds for the reverberation to fall by 60 dB. */
  readonly reverbSeconds: number;
  /** Signal-to-noise ratio in dB against pink room noise. */
  readonly snrDb: number;
}

/**
 * Stand-ins for a phone microphone, not measurements of one: `phone` is a quiet living room,
 * `noisy` a louder, more reverberant one.
 */
export const DEGRADATIONS = {
  phone: { highPassHz: 150, reverbMix: 0.25, reverbSeconds: 0.4, snrDb: 20 },
  noisy: { highPassHz: 200, reverbMix: 0.4, reverbSeconds: 0.7, snrDb: 10 },
} as const satisfies Record<string, Degradation>;

/** A small seeded random generator (mulberry32), uniform in [0, 1). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Apply a degradation: high-pass, then reverberation, then noise. The same seed gives the same noise. */
export function degrade(audio: Audio, how: Degradation, seed = 1): Audio {
  const { sampleRate } = audio;
  const filtered = highPass(audio.samples, sampleRate, how.highPassHz);
  const wet = reverb(filtered, sampleRate, how.reverbSeconds);
  const out = new Float32Array(filtered.length);
  for (let i = 0; i < out.length; i++)
    out[i] = (1 - how.reverbMix) * (filtered[i] ?? 0) + how.reverbMix * (wet[i] ?? 0);

  const noise = pinkNoise(out.length, seededRandom(seed));
  const gain = (rms(out) / (rms(noise) || 1)) * 10 ** (-how.snrDb / 20);
  for (let i = 0; i < out.length; i++) out[i] = (out[i] ?? 0) + gain * (noise[i] ?? 0);
  return { samples: out, sampleRate };
}

export function rms(samples: Float32Array): number {
  let sum = 0;
  for (const v of samples) sum += v * v;
  return samples.length === 0 ? 0 : Math.sqrt(sum / samples.length);
}

/** Second-order Butterworth high-pass. */
function highPass(input: Float32Array, sampleRate: number, hz: number): Float32Array {
  const w = (2 * Math.PI * hz) / sampleRate;
  const alpha = Math.sin(w) / Math.SQRT2;
  const cos = Math.cos(w);
  const a0 = 1 + alpha;
  const b0 = (1 + cos) / 2 / a0;
  const b1 = -(1 + cos) / a0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  const out = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i] ?? 0;
    const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    out[i] = y;
  }
  return out;
}

/** Comb delays (Schroeder's), in seconds; mutually prime-ish so their echoes do not line up. */
const COMBS = [0.0297, 0.0371, 0.0411, 0.0437] as const;
const ALLPASSES = [0.005, 0.0017] as const;

/** A Schroeder reverberator: four feedback combs in parallel, then two all-pass filters. Wet only. */
function reverb(input: Float32Array, sampleRate: number, seconds: number): Float32Array {
  let out = new Float32Array(input.length);
  for (const delaySeconds of COMBS) {
    const delay = Math.max(1, Math.round(delaySeconds * sampleRate));
    // Feedback for a 60 dB fall in `seconds`.
    const feedback = 10 ** ((-3 * delaySeconds) / seconds);
    const line = new Float32Array(input.length);
    for (let i = 0; i < input.length; i++) {
      line[i] = (input[i] ?? 0) + (i >= delay ? feedback * (line[i - delay] ?? 0) : 0);
      out[i] = (out[i] ?? 0) + (line[i] ?? 0) / COMBS.length;
    }
  }
  for (const delaySeconds of ALLPASSES) {
    const delay = Math.max(1, Math.round(delaySeconds * sampleRate));
    const g = 0.7;
    const next = new Float32Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const delayedIn = i >= delay ? (out[i - delay] ?? 0) : 0;
      const delayedOut = i >= delay ? (next[i - delay] ?? 0) : 0;
      next[i] = -g * (out[i] ?? 0) + delayedIn + g * delayedOut;
    }
    out = next;
  }
  return out;
}

/** Pink noise (Paul Kellet's filter on white noise). */
function pinkNoise(length: number, random: () => number): Float32Array {
  const out = new Float32Array(length);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = 2 * random() - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    out[i] = b0 + b1 + b2 + white * 0.1848;
  }
  return out;
}
