import type { Analysis, ChordEstimate } from './analysis.ts';
import type { Chord } from './chord.ts';
import { findCadences, labelNumerals } from './harmony.ts';

/**
 * The chords with the one at `index` replaced by a chord the listener set (`null` for no chord).
 * The corrected chord keeps its time span, is marked `userSet` and carries full confidence: the
 * listener's ear outranks the template match. An index outside the list changes nothing.
 */
export function correctChord(
  chords: readonly ChordEstimate[],
  index: number,
  chord: Chord | null,
): ChordEstimate[] {
  return chords.map((c, i) =>
    i === index ? { start: c.start, end: c.end, chord, confidence: 1, userSet: true } : c,
  );
}

/**
 * The analysis with new chords, and Roman numerals and cadences recomputed from them. The keys
 * are kept as detected: the chord-aware key step (`refineKeysWithChords`) also weighs the
 * recording's chroma, which is not kept after the analysis, and a single corrected chord seldom
 * outweighs the rest of the piece. Tempo and beats do not depend on the chords and are kept too.
 */
export function reharmonize(analysis: Analysis, chords: readonly ChordEstimate[]): Analysis {
  const numerals = labelNumerals(chords, analysis.keys ?? []);
  return { ...analysis, chords, numerals, cadences: findCadences(numerals) };
}
