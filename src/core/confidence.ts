/**
 * Confidence levels for chords and keys (see ADR 0013). Below `LOW_CONFIDENCE` a chord is right
 * about half the time (55%) on GuitarSet and a key 60%; from `HIGH_CONFIDENCE` chords are right
 * 87% and keys 89% of the time.
 */
export const LOW_CONFIDENCE = 0.25;
export const HIGH_CONFIDENCE = 0.5;

/** Whether a 0–1 confidence is low; no confidence (the detector gave none) is not low. */
export function isLowConfidence(confidence: number | undefined): boolean {
  return confidence !== undefined && !Number.isNaN(confidence) && confidence < LOW_CONFIDENCE;
}
