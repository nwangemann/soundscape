// The listener's corrections (chords, keys, bars) as an undoable list of edits. No React and no DOM types, so it
// is unit-tested in Node; the theory (numerals, cadences) is recomputed by `src/core/correction`.
import type { Analysis, ChordEstimate, KeyEstimate } from '@/core/analysis.ts';
import type { Chord, ChordQuality } from '@/core/chord.ts';
import {
  correctBars,
  correctChord,
  correctKey,
  reharmonize,
  rescaleBeats,
  retimeBeats,
  type BarChoice,
  type KeyChoice,
} from '@/core/correction.ts';

/**
 * One correction: set the chord at `index` (null for no chord), or put the detected one back;
 * the same for the key segment at `index`; place the bars, halve or double the beat, lay the beats
 * on a tapped grid (media times of the taps), or put the detected beats and bars back.
 */
export type ChordEdit =
  | { readonly kind: 'set'; readonly index: number; readonly chord: Chord | null }
  | { readonly kind: 'reset'; readonly index: number }
  | { readonly kind: 'setKey'; readonly index: number; readonly key: KeyChoice }
  | { readonly kind: 'resetKey'; readonly index: number }
  | ({ readonly kind: 'setBars' } & BarChoice)
  | { readonly kind: 'rescaleBeats'; readonly scale: 'half' | 'double' }
  | { readonly kind: 'retimeBeats'; readonly taps: readonly number[] }
  | { readonly kind: 'resetBars' };

export type CorrectionAction = ChordEdit | { readonly kind: 'undo' };

/**
 * Edits in the order they were made; undo drops the last one, so a reset can be undone too. Each
 * tap after the fourth sends the taps so far again: a run of taps (the same first tap) replaces
 * its own last edit, so one run is one undo step.
 */
export function correctionsReducer(
  edits: readonly ChordEdit[],
  action: CorrectionAction,
): readonly ChordEdit[] {
  if (action.kind === 'undo') return edits.slice(0, -1);
  const last = edits.at(-1);
  if (
    action.kind === 'retimeBeats' &&
    last?.kind === 'retimeBeats' &&
    last.taps[0] === action.taps[0]
  ) {
    return [...edits.slice(0, -1), action];
  }
  return [...edits, action];
}

/** The detected chords with the edits applied in order. */
export function applyEdits(
  detected: readonly ChordEstimate[],
  edits: readonly ChordEdit[],
): readonly ChordEstimate[] {
  return edits.reduce<readonly ChordEstimate[]>((chords, edit) => {
    if (edit.kind === 'set') return correctChord(chords, edit.index, edit.chord);
    if (edit.kind !== 'reset') return chords;
    const original = detected[edit.index];
    return original ? chords.map((c, i) => (i === edit.index ? original : c)) : chords;
  }, detected);
}

/** The detected key segments with the key edits applied in order. */
export function applyKeyEdits(
  detected: readonly KeyEstimate[],
  edits: readonly ChordEdit[],
): readonly KeyEstimate[] {
  return edits.reduce<readonly KeyEstimate[]>((keys, edit) => {
    if (edit.kind === 'setKey') return correctKey(keys, edit.index, edit.key);
    if (edit.kind !== 'resetKey') return keys;
    const original = detected[edit.index];
    return original ? keys.map((k, i) => (i === edit.index ? original : k)) : keys;
  }, detected);
}

/**
 * The analysis with the bar edits applied in order: each one works on the beats and bars the
 * edits before it left, and a reset puts the detected tempo, beats and bars back. Only those
 * fields change here, so a reset is the detected analysis itself.
 */
export function applyBarEdits(detected: Analysis, edits: readonly ChordEdit[]): Analysis {
  return edits.reduce<Analysis>((analysis, edit) => {
    if (edit.kind === 'setBars') return correctBars(analysis, edit);
    if (edit.kind === 'rescaleBeats') return rescaleBeats(analysis, edit.scale);
    if (edit.kind === 'retimeBeats') return retimeBeats(analysis, edit.taps);
    return edit.kind === 'resetBars' ? detected : analysis;
  }, detected);
}

/**
 * The analysis as the listener corrected it: chords and keys edited, numerals and cadences
 * recomputed, beats and bars placed. With no edits it is the detected analysis itself.
 */
export function correctedAnalysis(detected: Analysis, edits: readonly ChordEdit[]): Analysis {
  if (edits.length === 0) return detected;
  const keys = detected.keys && applyKeyEdits(detected.keys, edits);
  return reharmonize(
    { ...applyBarEdits(detected, edits), ...(keys && { keys }) },
    applyEdits(detected.chords ?? [], edits),
  );
}

/** The qualities the chord editor offers, in its order, with "none" for no chord. */
export type EditorQuality = 'maj' | 'min' | '7' | 'maj7' | 'min7' | 'dim' | 'none';

export const EDITOR_QUALITIES: readonly {
  readonly value: EditorQuality;
  readonly label: string;
}[] = [
  { value: 'maj', label: 'Major' },
  { value: 'min', label: 'Minor' },
  { value: '7', label: 'Dominant 7' },
  { value: 'maj7', label: 'Major 7' },
  { value: 'min7', label: 'Minor 7' },
  { value: 'dim', label: 'Diminished' },
  { value: 'none', label: 'No chord' },
];

const OFFERED = new Set<ChordQuality>(['maj', 'min', '7', 'maj7', 'min7', 'dim']);

/**
 * The editor's starting root and quality for a chord. Qualities the editor does not offer start
 * from the nearest one it does (diminished sevenths at diminished, the rest at major); no chord
 * starts at C so a root is ready when the listener picks a quality.
 */
export function editorValue(chord: Chord | null): {
  readonly root: number;
  readonly quality: EditorQuality;
} {
  if (!chord) return { root: 0, quality: 'none' };
  const quality: EditorQuality = OFFERED.has(chord.quality)
    ? (chord.quality as EditorQuality)
    : chord.quality === 'dim7' || chord.quality === 'hdim7'
      ? 'dim'
      : 'maj';
  return { root: chord.root, quality };
}

/** The chord the editor's root and quality describe; null for no chord. */
export function chordFromEditor(root: number, quality: EditorQuality): Chord | null {
  return quality === 'none' ? null : { root: ((root % 12) + 12) % 12, quality };
}

/**
 * The line above the editor, read out when it changes: the selected chord, its numeral, and
 * whether the listener set it, e.g. "Chord at 0:04: G (I) · set by you, detected Em".
 */
export function editSummary(
  block: { readonly name: string; readonly numeral?: string; readonly userSet?: true },
  time: string,
  detectedName: string,
): string {
  const numeral = block.numeral ? ` (${block.numeral})` : '';
  const source = block.userSet ? `set by you, detected ${detectedName}` : 'as detected';
  return `Chord at ${time}: ${block.name}${numeral} · ${source}`;
}
