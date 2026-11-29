import type { Audio } from './analysis.ts';
import { downsample, Fft, hann } from './dsp.ts';

/** Frame length and hop of the onset analysis, in samples at the downsampled rate (~46 ms, ~12 ms). */
const FRAME = 512;
const HOP = 128;
/** Length of the moving average taken off the envelope, so slow loudness changes do not count. */
const DETREND_SECONDS = 1;

/** How much new energy arrives at each moment: peaks at note starts and drum hits. */
export interface OnsetEnvelope {
  /** One value per frame, mean 0 and standard deviation 1 (or all 0 for silence). */
  readonly values: Float64Array;
  /** Seconds between values. */
  readonly hop: number;
}

/**
 * Onset strength by spectral flux: the sum over frequency of each log-magnitude bin's rise since the
 * previous frame (falls are ignored). The result has a 1 s moving average removed and is scaled to
 * unit standard deviation.
 */
export function onsetEnvelope(input: Audio): OnsetEnvelope {
  const audio = downsample(input);
  const fft = new Fft(FRAME);
  const window = hann(FRAME);
  const bins = FRAME / 2 + 1;
  let previous = new Float64Array(bins);
  let current = new Float64Array(bins);
  const count = Math.max(1, Math.ceil(audio.samples.length / HOP));
  const flux = new Float64Array(count);

  for (let f = 0; f < count; f++) {
    fft.magnitudes(audio.samples, f * HOP - FRAME / 2, window, current);
    let rise = 0;
    for (let k = 1; k < bins; k++) {
      const level = Math.log1p(1000 * (current[k] ?? 0));
      current[k] = level;
      if (f > 0) rise += Math.max(0, level - (previous[k] ?? 0));
    }
    flux[f] = rise;
    [previous, current] = [current, previous];
  }

  const hop = HOP / audio.sampleRate;
  const half = Math.max(1, Math.round(DETREND_SECONDS / hop / 2));
  const prefix = new Float64Array(count + 1);
  for (let i = 0; i < count; i++) prefix[i + 1] = (prefix[i] ?? 0) + (flux[i] ?? 0);
  const values = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const from = Math.max(0, i - half);
    const to = Math.min(count, i + half + 1);
    values[i] = (flux[i] ?? 0) - ((prefix[to] ?? 0) - (prefix[from] ?? 0)) / (to - from);
  }
  const deviation = Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / count);
  if (deviation > 1e-12) for (let i = 0; i < count; i++) values[i] = (values[i] ?? 0) / deviation;
  return { values, hop };
}
