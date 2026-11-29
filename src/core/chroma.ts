import type { Audio } from './analysis.ts';
import { downsample, Fft, hann } from './dsp.ts';
import { midiToFrequency } from './pitch.ts';

/** Notes folded into the chroma: C2 (65 Hz) to B6 (1976 Hz). */
const LOWEST_NOTE = 36;
const HIGHEST_NOTE = 95;
/** Frame length; long enough that neighbouring semitones in the bass fall in different bins. */
const FRAME_SECONDS = 0.34;
/** Frames per frame length: hops of about 85 ms. */
const OVERLAP = 4;

/** Twelve-bin pitch-class energy over time. */
export interface Chromagram {
  /** One 12-value vector per frame, index 0 = C. Values are amplitudes, not normalised. */
  readonly frames: readonly Float64Array[];
  /** Seconds between frame centres. */
  readonly hop: number;
  /** Seconds from the start of the audio to the centre of frame 0. */
  readonly offset: number;
}

/**
 * Compute a chromagram: downsample, take windowed FFT frames, add each note's spectral energy
 * (bins within half a semitone of it, equal temperament at A4 = 440 Hz), then fold the notes into
 * pitch classes. Each note contributes the square root of its energy, so a loud bass does not
 * drown the upper voices.
 */
export function chromagram(input: Audio): Chromagram {
  const audio = downsample(input);
  const size = 2 ** Math.round(Math.log2(FRAME_SECONDS * audio.sampleRate));
  const hopSamples = size / OVERLAP;
  const fft = new Fft(size);
  const window = hann(size);
  const spectrum = new Float64Array(size / 2 + 1);
  const binHz = audio.sampleRate / size;

  // Bin ranges per note, from half a semitone below to half a semitone above.
  const notes = [];
  for (let midi = LOWEST_NOTE; midi <= HIGHEST_NOTE; midi++) {
    const low = Math.ceil(midiToFrequency(midi - 0.5) / binHz);
    const high = Math.floor(midiToFrequency(midi + 0.5) / binHz);
    const nearest = Math.round(midiToFrequency(midi) / binHz);
    notes.push({ pc: midi % 12, low: Math.min(low, nearest), high: Math.max(high, nearest) });
  }

  const frames: Float64Array[] = [];
  const count = Math.max(1, Math.ceil(audio.samples.length / hopSamples));
  for (let f = 0; f < count; f++) {
    fft.magnitudes(audio.samples, f * hopSamples - size / 2, window, spectrum);
    const chroma = new Float64Array(12);
    for (const { pc, low, high } of notes) {
      let energy = 0;
      for (let k = low; k <= high; k++) energy += (spectrum[k] ?? 0) ** 2;
      chroma[pc] = (chroma[pc] ?? 0) + Math.sqrt(energy);
    }
    frames.push(chroma);
  }
  return { frames, hop: hopSamples / audio.sampleRate, offset: 0 };
}
