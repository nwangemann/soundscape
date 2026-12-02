import type { Analysis, ChordEstimate, KeyEstimate } from './analysis.ts';
import { sameChord, type Chord } from './chord.ts';
import {
  findCadences,
  labelNumerals,
  phraseEndsOf,
  romanNumeral,
  tonalityOf,
  type KeyOf,
} from './harmony.ts';
import { neighbourKeys } from './key.ts';
import type { Mode } from './mode.ts';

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
  return {
    ...analysis,
    chords,
    numerals,
    cadences: findCadences(numerals, phraseEndsOf(analysis.sections)),
  };
}

/** A key as the listener names it: a tonic pitch class and a mode. */
export interface KeyChoice {
  readonly tonic: number;
  readonly mode: Mode;
}

/**
 * The key segments with the one at `index` set by the listener. It keeps its time span, is marked
 * `userSet` with full confidence, and loses its rival: the listener has settled the question. An
 * index outside the list changes nothing.
 */
export function correctKey(
  keys: readonly KeyEstimate[],
  index: number,
  key: KeyChoice,
): KeyEstimate[] {
  return keys.map((k, i) =>
    i === index
      ? {
          start: k.start,
          end: k.end,
          tonic: key.tonic,
          mode: key.mode,
          confidence: 1,
          userSet: true,
        }
      : k,
  );
}

/** A key the listener's own chord corrections point to, for one key segment. */
export interface KeySuggestion extends KeyChoice {
  /** Index of the key segment it would replace. */
  readonly index: number;
  /** How many of the listener's chords in the segment fit it, and how many fit the current key. */
  readonly fits: number;
  readonly fitsNow: number;
}

const keyChoice = (key: KeyOf): KeyChoice => ({ tonic: key.tonic, mode: key.tonality });

/** How many of the chords are diatonic in the key. */
const fit = (list: readonly (ChordEstimate & { chord: Chord })[], key: KeyOf) =>
  list.filter((c) => romanNumeral(c.chord, key)?.function === 'diatonic').length;

/**
 * A neighbour key (relative, a fifth either way, parallel) that the listener's corrected chords
 * fit better than the key detected for their segment, or undefined. It takes at least two chords
 * the listener set in the segment, and the neighbour must hold more of them diatonically than the
 * current key does; ties between neighbours go to the one more of all the segment's chords fit.
 * Segments the listener already set are left alone. Modal keys are compared as major or minor.
 */
export function suggestKey(analysis: Analysis): KeySuggestion | undefined {
  const keys = analysis.keys ?? [];
  const chords = analysis.chords ?? [];
  for (const [index, segment] of keys.entries()) {
    if (segment.userSet) continue;
    const inside = chords.filter(
      (c): c is ChordEstimate & { chord: Chord } =>
        c.chord !== null &&
        (c.start + c.end) / 2 >= segment.start &&
        (c.start + c.end) / 2 < segment.end,
    );
    const mine = inside.filter((c) => c.userSet);
    if (mine.length < 2) continue;
    const [current, ...others] = neighbourKeys({
      tonic: segment.tonic,
      tonality: tonalityOf(segment.mode),
    });
    if (!current) continue;
    const fitsNow = fit(mine, current);
    let best: { key: KeyOf; fits: number; all: number } | undefined;
    for (const key of others) {
      const fits = fit(mine, key);
      const all = fit(inside, key);
      if (!best || fits > best.fits || (fits === best.fits && all > best.all))
        best = { key, fits, all };
    }
    if (best && best.fits > fitsNow && best.fits >= 2) {
      return { index, ...keyChoice(best.key), fits: best.fits, fitsNow };
    }
  }
  return undefined;
}
