import type { Audio } from './analysis.ts';

/** Highest sample rate the analysis works at; pitch content above ~2 kHz is not used. */
export const ANALYSIS_MAX_RATE = 12000;

/**
 * Downsample by the smallest whole factor that brings the rate to `maxRate` or below
 * (44.1 kHz → 11 025 Hz, 48 kHz → 12 kHz, 22.05 kHz → 11 025 Hz), with a windowed-sinc
 * low-pass first so higher frequencies do not fold down as aliases. Audio already slow enough
 * is returned unchanged. With `wrap`, the audio is taken as one period of a repeating signal: the
 * filter reads past each end into the other, as it would in the middle of copies played end to
 * end; otherwise it reads silence there.
 */
export function downsample(audio: Audio, maxRate = ANALYSIS_MAX_RATE, wrap = false): Audio {
  const whole = Math.max(1, Math.ceil(audio.sampleRate / maxRate));
  if (whole === 1) return audio;

  const taps = lowPassTaps(0.45 / whole, 16 * whole + 1);
  const half = (taps.length - 1) / 2;
  const input = audio.samples;
  const output = new Float32Array(Math.floor(input.length / whole));
  for (let o = 0; o < output.length; o++) {
    const centre = o * whole;
    let sum = 0;
    for (let t = 0; t < taps.length; t++) {
      const i = centre + t - half;
      if (wrap)
        sum += (input[((i % input.length) + input.length) % input.length] ?? 0) * (taps[t] ?? 0);
      else if (i >= 0 && i < input.length) sum += (input[i] ?? 0) * (taps[t] ?? 0);
    }
    output[o] = sum;
  }
  return { samples: output, sampleRate: audio.sampleRate / whole };
}

/** Blackman-windowed sinc low-pass; `cutoff` is a fraction of the sample rate (0–0.5). */
function lowPassTaps(cutoff: number, length: number): Float64Array {
  const taps = new Float64Array(length);
  const middle = (length - 1) / 2;
  let sum = 0;
  for (let i = 0; i < length; i++) {
    const x = i - middle;
    const sinc = x === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * x) / (Math.PI * x);
    const window =
      0.42 -
      0.5 * Math.cos((2 * Math.PI * i) / (length - 1)) +
      0.08 * Math.cos((4 * Math.PI * i) / (length - 1));
    taps[i] = sinc * window;
    sum += taps[i] ?? 0;
  }
  for (let i = 0; i < length; i++) taps[i] = (taps[i] ?? 0) / sum;
  return taps;
}

/** Periodic Hann window of a given length. */
export function hann(length: number): Float64Array {
  return Float64Array.from({ length }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length));
}

/** Radix-2 FFT of a fixed power-of-two size, reusing its buffers between calls. */
export class Fft {
  readonly size: number;
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly reversed: Uint32Array;

  constructor(size: number) {
    if (size < 2 || (size & (size - 1)) !== 0)
      throw new RangeError(`FFT size must be a power of two, got ${size}`);
    this.size = size;
    this.re = new Float64Array(size);
    this.im = new Float64Array(size);
    this.cos = Float64Array.from({ length: size / 2 }, (_, i) =>
      Math.cos((2 * Math.PI * i) / size),
    );
    this.sin = Float64Array.from(
      { length: size / 2 },
      (_, i) => -Math.sin((2 * Math.PI * i) / size),
    );
    const bits = Math.log2(size);
    this.reversed = Uint32Array.from({ length: size }, (_, i) => {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      return r;
    });
  }

  /**
   * Magnitude spectrum (bins 0…size/2) of `input[offset…offset+size)` multiplied by `window`;
   * samples past the end of `input` count as zero.
   */
  magnitudes(input: Float32Array, offset: number, window: Float64Array, out: Float64Array): void {
    const { size, re, im, reversed } = this;
    for (let i = 0; i < size; i++) {
      const j = reversed[i] ?? 0;
      re[j] = (input[offset + i] ?? 0) * (window[i] ?? 0);
      im[j] = 0;
    }
    for (let span = 1; span < size; span *= 2) {
      const stride = size / (2 * span);
      for (let start = 0; start < size; start += 2 * span) {
        for (let k = 0; k < span; k++) {
          const wr = this.cos[k * stride] ?? 0;
          const wi = this.sin[k * stride] ?? 0;
          const a = start + k;
          const b = a + span;
          const br = re[b] ?? 0;
          const bi = im[b] ?? 0;
          const tr = br * wr - bi * wi;
          const ti = br * wi + bi * wr;
          re[b] = (re[a] ?? 0) - tr;
          im[b] = (im[a] ?? 0) - ti;
          re[a] = (re[a] ?? 0) + tr;
          im[a] = (im[a] ?? 0) + ti;
        }
      }
    }
    for (let k = 0; k <= size / 2; k++) out[k] = Math.hypot(re[k] ?? 0, im[k] ?? 0);
  }
}
