import type { OnsetEnvelope } from './onset.ts';

/** Tempi considered, in beats per minute. */
const MIN_BPM = 40;
const MAX_BPM = 240;

export interface BeatOptions {
  /** Most likely tempo before any audio is heard; the prior is centred here. */
  readonly preferredBpm?: number;
  /** Width of the tempo prior, in octaves (standard deviation of log2 tempo). */
  readonly priorWidth?: number;
  /**
   * Weight of the autocorrelation at half the beat period (the eighth notes) and at twice it (the
   * half-bar), added to the beat's own. A beat level whose subdivision and grouping are also
   * periodic wins over a dotted or triplet period that only lines up by itself.
   */
  readonly halfWeight?: number;
  readonly doubleWeight?: number;
  /** How strongly the beat tracker keeps to the tempo against following the onsets. */
  readonly tightness?: number;
}

export const BEAT_DEFAULTS = {
  preferredBpm: 130,
  priorWidth: 0.75,
  halfWeight: 1,
  doubleWeight: 0.5,
  tightness: 100,
} as const satisfies Required<BeatOptions>;

/**
 * Global tempo from the autocorrelation of the onset envelope. Each lag between 40 and 240 BPM is
 * scored by its autocorrelation plus weighted autocorrelation at half and twice the lag, times a
 * log-normal prior around `preferredBpm`; the peak is refined by parabolic interpolation. Returns
 * BPM, or undefined when nothing is periodic.
 */
export function estimateTempo(
  onsets: OnsetEnvelope,
  options: BeatOptions = {},
): number | undefined {
  const { preferredBpm, priorWidth, halfWeight, doubleWeight } = { ...BEAT_DEFAULTS, ...options };
  const { values, hop } = onsets;
  const minLag = Math.max(1, Math.floor(60 / MAX_BPM / hop));
  const maxLag = Math.min(values.length - 1, Math.ceil(60 / MIN_BPM / hop));
  if (maxLag <= minLag) return undefined;

  const positive = values.map((v) => Math.max(0, v));
  const longest = Math.min(positive.length - 1, 2 * (maxLag + 1));
  const autocorrelation = new Float64Array(longest + 2);
  for (let lag = 1; lag <= longest; lag++) {
    let sum = 0;
    for (let i = lag; i < positive.length; i++)
      sum += (positive[i] ?? 0) * (positive[i - lag] ?? 0);
    autocorrelation[lag] = sum / (positive.length - lag);
  }
  /** Autocorrelation at a fractional lag, linearly interpolated; 0 beyond the computed range. */
  const at = (lag: number) => {
    const i = Math.floor(lag);
    const f = lag - i;
    return (autocorrelation[i] ?? 0) * (1 - f) + (autocorrelation[i + 1] ?? 0) * f;
  };

  const scores = new Float64Array(maxLag + 2);
  const preferredLag = 60 / preferredBpm / hop;
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    const metrical = at(lag) + halfWeight * at(lag / 2) + doubleWeight * at(2 * lag);
    const prior = Math.exp(-0.5 * (Math.log2(lag / preferredLag) / priorWidth) ** 2);
    scores[lag] = metrical * prior;
  }
  let best = minLag;
  for (let lag = minLag; lag <= maxLag; lag++)
    if ((scores[lag] ?? 0) > (scores[best] ?? 0)) best = lag;
  if (!((scores[best] ?? 0) > 0)) return undefined;

  const left = scores[best - 1] ?? 0;
  const centre = scores[best] ?? 0;
  const right = scores[best + 1] ?? 0;
  const curve = left - 2 * centre + right;
  const shift = curve < 0 ? (0.5 * (left - right)) / curve : 0;
  return 60 / ((best + shift) * hop);
}

/**
 * Beat times by dynamic programming (Ellis 2007): each frame's score is its onset strength plus the
 * best score one beat earlier, minus a penalty that grows with how far that gap strays from the
 * tempo's period. Backtracking from the best frame in the final period gives the beats.
 */
export function trackBeats(
  onsets: OnsetEnvelope,
  bpm: number,
  options: BeatOptions = {},
): number[] {
  const { tightness } = { ...BEAT_DEFAULTS, ...options };
  const { values, hop } = onsets;
  const period = 60 / bpm / hop;
  const score = new Float64Array(values.length);
  const back = new Int32Array(values.length).fill(-1);
  const earliest = Math.round(2 * period);
  const latest = Math.max(1, Math.round(period / 2));

  for (let t = 0; t < values.length; t++) {
    let best = 0;
    let from = -1;
    for (let prev = t - earliest; prev <= t - latest; prev++) {
      if (prev < 0) continue;
      const stray = Math.log((t - prev) / period);
      const candidate = (score[prev] ?? 0) - tightness * stray * stray;
      if (from < 0 || candidate > best) {
        best = candidate;
        from = prev;
      }
    }
    score[t] = (values[t] ?? 0) + (from >= 0 ? best : 0);
    back[t] = from;
  }

  let end = values.length - 1;
  for (let t = Math.max(0, values.length - Math.round(period)); t < values.length; t++) {
    if ((score[t] ?? 0) > (score[end] ?? 0)) end = t;
  }
  const frames: number[] = [];
  for (let t = end; t >= 0; t = back[t] ?? -1) frames.push(t);
  frames.reverse();

  // Drop beats placed in silence before the first clear onset or after the last one.
  let first = 0;
  while (first < values.length && (values[first] ?? 0) < 1) first++;
  let last = values.length - 1;
  while (last > 0 && (values[last] ?? 0) < 1) last--;
  const slack = period / 4;
  return frames.filter((t) => t >= first - slack && t <= last + slack).map((t) => t * hop);
}

/** Tempo from beat times: the slope of a least-squares line through beat number against time. */
export function tempoFromBeats(beats: readonly number[]): number | undefined {
  if (beats.length < 4) return undefined;
  const n = beats.length;
  const meanIndex = (n - 1) / 2;
  const meanTime = beats.reduce((a, b) => a + b, 0) / n;
  let covariance = 0;
  let variance = 0;
  beats.forEach((time, i) => {
    covariance += (i - meanIndex) * (time - meanTime);
    variance += (i - meanIndex) ** 2;
  });
  const secondsPerBeat = covariance / variance;
  return secondsPerBeat > 0 ? 60 / secondsPerBeat : undefined;
}
