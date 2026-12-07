import { describe, expect, it } from 'vitest';
import type { Analysis, ChordEstimate } from '@/core/analysis.ts';
import type { Chord } from '@/core/chord.ts';
import {
  applyEdits,
  chordFromEditor,
  correctedAnalysis,
  correctionsReducer,
  editorValue,
  editSummary,
  type ChordEdit,
} from './corrections.ts';

const maj = (root: number): Chord => ({ root, quality: 'maj' });
const min = (root: number): Chord => ({ root, quality: 'min' });
const at = (i: number, chord: Chord | null): ChordEstimate => ({
  start: i,
  end: i + 1,
  chord,
  confidence: 0.1,
});

// G major, I–V–vi–IV.
const LOOP = [at(0, maj(7)), at(1, maj(2)), at(2, min(4)), at(3, maj(0))];
const DETECTED: Analysis = {
  keys: [{ start: 0, end: 4, tonic: 7, mode: 'major' }],
  chords: LOOP,
  numerals: [],
  cadences: [],
};

describe('correctionsReducer', () => {
  it('appends edits and undo drops the last one', () => {
    let edits: readonly ChordEdit[] = [];
    edits = correctionsReducer(edits, { kind: 'set', index: 2, chord: maj(7) });
    edits = correctionsReducer(edits, { kind: 'reset', index: 2 });
    expect(edits.map((e) => e.kind)).toEqual(['set', 'reset']);
    edits = correctionsReducer(edits, { kind: 'undo' });
    expect(edits).toEqual([{ kind: 'set', index: 2, chord: maj(7) }]);
    edits = correctionsReducer(correctionsReducer(edits, { kind: 'undo' }), { kind: 'undo' });
    expect(edits).toEqual([]);
  });
});

describe('applyEdits', () => {
  it('applies sets in order, later ones winning', () => {
    const out = applyEdits(LOOP, [
      { kind: 'set', index: 1, chord: null },
      { kind: 'set', index: 1, chord: maj(9) },
    ]);
    expect(out[1]).toMatchObject({ chord: maj(9), confidence: 1, userSet: true });
  });

  it('puts the detected chord back on reset', () => {
    const out = applyEdits(LOOP, [
      { kind: 'set', index: 2, chord: maj(7) },
      { kind: 'reset', index: 2 },
    ]);
    expect(out[2]).toBe(LOOP[2]);
  });

  it('ignores a reset outside the list', () => {
    expect(applyEdits(LOOP, [{ kind: 'reset', index: 7 }])).toEqual(LOOP);
  });
});

describe('correctedAnalysis', () => {
  it('is the detected analysis itself with no edits', () => {
    expect(correctedAnalysis(DETECTED, [])).toBe(DETECTED);
  });

  it('recomputes numerals and cadences from the corrected chords', () => {
    const out = correctedAnalysis(DETECTED, [{ kind: 'set', index: 2, chord: maj(7) }]);
    expect(out.numerals?.map((n) => n.numeral)).toEqual(['I', 'V', 'I', 'IV']);
    expect(out.cadences?.map((c) => c.type)).toEqual(['authentic']);
    expect(out.keys).toBe(DETECTED.keys);
  });

  it('places bars, rescales the beat, and resets to the detected bars', () => {
    const barred: Analysis = {
      ...DETECTED,
      tempo: 120,
      beats: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
      downbeats: [0, 2],
      beatsPerBar: 4,
      barConfidence: 0.1,
    };
    const three = correctedAnalysis(barred, [{ kind: 'setBars', beatsPerBar: 3, anchor: 0.5 }]);
    expect(three).toMatchObject({ downbeats: [0.5, 2, 3.5], beatsPerBar: 3, barsUserSet: true });
    const half = correctedAnalysis(barred, [
      { kind: 'setBars', beatsPerBar: 2, anchor: 0.5 },
      { kind: 'rescaleBeats', scale: 'half' },
    ]);
    expect(half.beats).toEqual([0.5, 1.5, 2.5, 3.5]);
    expect(half.downbeats).toEqual([0.5, 2.5]);
    const reset = correctedAnalysis(barred, [
      { kind: 'rescaleBeats', scale: 'double' },
      { kind: 'set', index: 2, chord: maj(7) },
      { kind: 'resetBars' },
    ]);
    expect(reset).toMatchObject({ beats: barred.beats, downbeats: [0, 2], barConfidence: 0.1 });
    expect(reset.barsUserSet).toBeUndefined();
    expect(reset.chords?.[2]).toMatchObject({ userSet: true });
  });

  it('lays the beats on a tapped grid, one run of taps one undo step', () => {
    const run = [
      { kind: 'retimeBeats', taps: [1, 1.6, 2.2, 2.8] },
      { kind: 'retimeBeats', taps: [1, 1.6, 2.2, 2.8, 3.4] },
    ] as const;
    const edits = run.reduce<readonly ChordEdit[]>(correctionsReducer, [{ kind: 'resetBars' }]);
    expect(edits).toEqual([{ kind: 'resetBars' }, run[1]]);
    expect(correctedAnalysis(DETECTED, edits).tempo).toBeCloseTo(100, 9);
    // A new run is a new step.
    const next = correctionsReducer(edits, { kind: 'retimeBeats', taps: [5, 5.5, 6, 6.5] });
    expect(next).toHaveLength(3);
    expect(correctionsReducer(next, { kind: 'undo' })).toEqual(edits);
  });

  it('undo drops a bar edit like any other', () => {
    const edits = correctionsReducer([{ kind: 'resetBars' }], { kind: 'undo' });
    expect(edits).toEqual([]);
  });
});

describe('editor values', () => {
  it('starts from the chord, mapping qualities it does not offer to the nearest', () => {
    expect(editorValue(min(4))).toEqual({ root: 4, quality: 'min' });
    expect(editorValue({ root: 2, quality: 'min7' })).toEqual({ root: 2, quality: 'min7' });
    expect(editorValue({ root: 11, quality: 'hdim7' })).toEqual({ root: 11, quality: 'dim' });
    expect(editorValue({ root: 5, quality: 'sus4' })).toEqual({ root: 5, quality: 'maj' });
    expect(editorValue(null)).toEqual({ root: 0, quality: 'none' });
  });

  it('turns a root and quality back into a chord, or none', () => {
    expect(chordFromEditor(7, 'maj7')).toEqual({ root: 7, quality: 'maj7' });
    expect(chordFromEditor(14, 'dim')).toEqual({ root: 2, quality: 'dim' });
    expect(chordFromEditor(3, 'none')).toBeNull();
  });
});

describe('editSummary', () => {
  it('names the chord, its numeral and where it came from', () => {
    expect(editSummary({ name: 'Em', numeral: 'vi' }, '0:04', 'Em')).toBe(
      'Chord at 0:04: Em (vi) · as detected',
    );
    expect(editSummary({ name: 'N.C.', userSet: true }, '0:04', 'Em')).toBe(
      'Chord at 0:04: N.C. · set by you, detected Em',
    );
  });
});

describe('key edits', () => {
  it('set a key, recount the numerals, and undo like chord edits', () => {
    const toMinor: ChordEdit = { kind: 'setKey', index: 0, key: { tonic: 4, mode: 'minor' } };
    const edits = correctionsReducer([], toMinor);
    const out = correctedAnalysis(DETECTED, edits);
    expect(out.keys?.[0]).toMatchObject({ tonic: 4, mode: 'minor', userSet: true });
    expect(out.numerals?.map((n) => n.numeral)).toEqual(['III', 'VII', 'i', 'VI']);
    expect(out.chords).toEqual(LOOP);
    expect(correctedAnalysis(DETECTED, correctionsReducer(edits, { kind: 'undo' }))).toBe(DETECTED);
  });

  it('put the detected key back on reset, keeping chord edits', () => {
    const edits: ChordEdit[] = [
      { kind: 'setKey', index: 0, key: { tonic: 4, mode: 'minor' } },
      { kind: 'set', index: 2, chord: maj(7) },
      { kind: 'resetKey', index: 0 },
    ];
    const out = correctedAnalysis(DETECTED, edits);
    expect(out.keys).toEqual(DETECTED.keys);
    expect(out.chords?.[2]).toMatchObject({ chord: maj(7), userSet: true });
  });
});
