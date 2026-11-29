import { midiToFrequency } from '../core/pitch.ts';
import type { Arrangement, DrumHit, Note } from './arrange.ts';

export const DEFAULT_SAMPLE_RATE = 22050;

const HARMONICS = 10;
/** Slight string stiffness, so overtones sit a little sharp as on a real piano or guitar. */
const INHARMONICITY = 0.0002;
const ATTACK = 0.008;
const RELEASE = 0.08;
/** Decay time of the fundamental; higher harmonics fade faster. */
const DECAY = 1.4;

/**
 * Render an arrangement to mono samples with a small additive synth: each note is a sum of decaying
 * harmonics, drums are shaped noise and a pitch-swept sine. Deterministic: the same input gives the
 * same samples. Peak-normalised to 0.9.
 */
export function render(
  arrangement: Arrangement,
  duration: number,
  sampleRate = DEFAULT_SAMPLE_RATE,
): Float32Array {
  const out = new Float32Array(Math.ceil(duration * sampleRate));
  for (const note of arrangement.notes) addNote(out, note, sampleRate);
  const random = mulberry32(0x50c4d);
  for (const hit of arrangement.drums) addDrum(out, hit, sampleRate, random);

  let peak = 0;
  for (const s of out) peak = Math.max(peak, Math.abs(s));
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] = ((out[i] ?? 0) / peak) * 0.9;
  return out;
}

function addNote(out: Float32Array, note: Note, sampleRate: number): void {
  const f0 = midiToFrequency(note.midi);
  const first = Math.max(0, Math.round(note.start * sampleRate));
  const held = note.duration * sampleRate;
  const last = Math.min(out.length, first + Math.ceil(held + RELEASE * sampleRate));
  const gain = 0.12 * note.velocity;

  for (let k = 1; k <= HARMONICS; k++) {
    const fk = k * f0 * Math.sqrt(1 + INHARMONICITY * k * k);
    if (fk >= sampleRate / 2) break;
    const amplitude = gain / k ** 1.5;
    const decay = DECAY / (1 + 0.35 * (k - 1));
    const w = (2 * Math.PI * fk) / sampleRate;
    for (let i = first; i < last; i++) {
      const n = i - first;
      const t = n / sampleRate;
      const attack = Math.min(1, t / ATTACK);
      const release = n < held ? 1 : Math.max(0, 1 - (n - held) / (RELEASE * sampleRate));
      out[i] = (out[i] ?? 0) + amplitude * attack * release * Math.exp(-t / decay) * Math.sin(w * n);
    }
  }
}

function addDrum(out: Float32Array, hit: DrumHit, sampleRate: number, random: () => number): void {
  const first = Math.max(0, Math.round(hit.time * sampleRate));
  const length = { kick: 0.25, snare: 0.18, hat: 0.05 }[hit.kind];
  const last = Math.min(out.length, first + Math.ceil(length * sampleRate));
  let phase = 0;
  let previousNoise = 0;
  for (let i = first; i < last; i++) {
    const t = (i - first) / sampleRate;
    let sample = 0;
    if (hit.kind === 'kick') {
      phase += (2 * Math.PI * (50 + 90 * Math.exp(-t / 0.03))) / sampleRate;
      sample = 0.5 * Math.sin(phase) * Math.exp(-t / 0.08);
    } else {
      const noise = random() * 2 - 1;
      const bright = noise - previousNoise;
      previousNoise = noise;
      sample =
        hit.kind === 'hat'
          ? 0.12 * bright * Math.exp(-t / 0.012)
          : 0.18 * noise * Math.exp(-t / 0.05) +
            0.1 * Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t / 0.04);
    }
    out[i] = (out[i] ?? 0) + hit.velocity * sample;
  }
}

/** Small seeded PRNG, so drum noise is the same on every render. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
