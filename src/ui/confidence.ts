// How sure the analysis is, in words. No React and no DOM types, so it is unit-tested in Node.

export type ConfidenceLevel = 'high' | 'medium' | 'low';

/**
 * Confidence below this is "low". On GuitarSet such chords are right about half the time (55%)
 * and such keys 60%; see ADR 0013.
 */
export const LOW_CONFIDENCE = 0.25;
/** Confidence at or above this is "high": chords right 87% and keys 89% of the time on GuitarSet. */
export const HIGH_CONFIDENCE = 0.5;

/** The level for a 0–1 confidence; undefined when the analysis gave none. */
export function confidenceLevel(confidence: number | undefined): ConfidenceLevel | undefined {
  if (confidence === undefined || Number.isNaN(confidence)) return undefined;
  if (confidence < LOW_CONFIDENCE) return 'low';
  return confidence < HIGH_CONFIDENCE ? 'medium' : 'high';
}

const CHORD_WORDS: Readonly<Record<ConfidenceLevel, string>> = {
  high: 'clear match',
  medium: 'fairly clear match',
  low: 'unsure: another chord fits almost as well',
};

/** A chord's confidence in a few words, for its tooltip. */
export function chordConfidenceText(level: ConfidenceLevel | undefined): string | undefined {
  return level && CHORD_WORDS[level];
}

/** The line under the timeline that explains the faded blocks; only when some chord is unsure. */
export const UNSURE_CHORDS_HINT =
  'Faded chords with a dashed outline are uncertain: another chord fits almost as well, so check them by ear.';

/** The note under the key when it is uncertain. */
export const UNSURE_KEY_HINT =
  'uncertain: a closely related key (relative, a fifth away or parallel) fits almost as well';
