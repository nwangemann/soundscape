import type { Analysis, ChordEstimate } from './analysis.ts';
import { sameChord, type Chord } from './chord.ts';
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
 * The chords with each run of the same chord (or of no chord) joined into one span, as a lead
 * sheet ties a held chord. A correction can leave two equal chords side by side (Em corrected to
 * G after a G); the theory should read one G, not I followed by I. The first chord's confidence
 * and source stand for the run.
 */
export function mergeRepeats(chords: readonly ChordEstimate[]): ChordEstimate[] {
  const out: ChordEstimate[] = [];
  for (const c of chords) {
    const last = out.at(-1);
    if (last && last.end >= c.start - 1e-6 && sameChord(last.chord, c.chord)) {
      out[out.length - 1] = { ...last, end: c.end };
    } else out.push(c);
  }
  return out;
}

/**
 * The analysis with new chords, and Roman numerals and cadences recomputed from them. The keys
 * are kept as detected: the chord-aware key step (`refineKeysWithChords`) also weighs the
 * recording's chroma, which is not kept after the analysis, and a single corrected chord seldom
 * outweighs the rest of the piece. Tempo and beats do not depend on the chords and are kept too.
 */
export function reharmonize(analysis: Analysis, chords: readonly ChordEstimate[]): Analysis {
  // Numerals are counted from the chords with repeats joined; the chords themselves stay one per
  // detected span, so the listener's edits keep pointing at the blocks they were made on.
  const numerals = labelNumerals(mergeRepeats(chords), analysis.keys ?? []);
  return { ...analysis, chords, numerals, cadences: findCadences(numerals) };
}
