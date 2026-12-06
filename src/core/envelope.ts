/** How many loudness values describe a whole file: enough for one per few pixels on a wide screen. */
export const ENVELOPE_BUCKETS = 512;

/**
 * The loudness outline of a whole recording: the samples are cut into `buckets` equal spans and
 * each span gives its RMS level, scaled so the loudest span is 1. It is the shape of the file for
 * drawing, not a measurement. Fewer samples than buckets gives one value per sample; silence
 * gives zeros.
 */
export function loudnessEnvelope(
  samples: Float32Array,
  buckets: number = ENVELOPE_BUCKETS,
): Float32Array {
  if (!Number.isInteger(buckets) || buckets < 1)
    throw new Error(`loudnessEnvelope needs a positive whole number of buckets, got ${buckets}`);
  const count = Math.min(buckets, samples.length);
  const envelope = new Float32Array(count);
  let loudest = 0;
  for (let b = 0; b < count; b++) {
    const from = Math.floor((b * samples.length) / count);
    const to = Math.floor(((b + 1) * samples.length) / count);
    let sum = 0;
    for (let i = from; i < to; i++) sum += samples[i]! * samples[i]!;
    const rms = Math.sqrt(sum / (to - from));
    envelope[b] = rms;
    if (rms > loudest) loudest = rms;
  }
  if (loudest > 0) for (let b = 0; b < count; b++) envelope[b]! /= loudest;
  return envelope;
}
