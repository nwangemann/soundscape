import { describe, expect, it } from 'vitest';
import type { Analysis, ChordEstimate } from './analysis';
import type { Chord } from './chord';
import { correctChord, correctKey, mergeRepeats, reharmonize, suggestKey } from './correction';

const maj = (root: number): Chord => ({ root, quality: 'maj' });
const min = (root: number): Chord => ({ root, quality: 'min' });
const at = (i: number, chord: Chord | null, confidence = 0.1): ChordEstimate => ({
  start: i,
  end: i + 1,
  chord,
  confidence,
});

// G major, I–V–vi–IV: G, D, Em, C.
const LOOP: ChordEstimate[] = [at(0, maj(7)), at(1, maj(2)), at(2, min(4)), at(3, maj(0))];
const DETECTED: Analysis = {
  keys: [{ start: 0, end: 4, tonic: 7, mode: 'major', confidence: 0.2 }],
  chords: LOOP,
  tempo: 120,
  beats: [0, 0.5, 1],
  downbeats: [0, 1],
  beatsPerBar: 4,
  barConfidence: 0.6,
};

describe('correctChord', () => {
  it('replaces one chord, keeps its span, and marks it user-set with full confidence', () => {
    const out = correctChord(LOOP, 2, maj(7));
    expect(out[2]).toEqual({ start: 2, end: 3, chord: maj(7), confidence: 1, userSet: true });
    expect(out.filter((_, i) => i !== 2)).toEqual(LOOP.filter((_, i) => i !== 2));
    expect(LOOP[2]?.chord).toEqual(min(4));
  });

  it('can set no chord', () => {
    expect(correctChord(LOOP, 0, null)[0]).toMatchObject({ chord: null, userSet: true });
  });

  it('ignores an index outside the list', () => {
    expect(correctChord(LOOP, 9, maj(0))).toEqual(LOOP);
  });
});

describe('reharmonize', () => {
  it('names the detected chords as the analysis would', () => {
    const out = reharmonize(DETECTED, LOOP);
    expect(out.numerals?.map((n) => n.numeral)).toEqual(['I', 'V', 'vi', 'IV']);
    expect(out.cadences?.map((c) => c.type)).toEqual(['deceptive']);
  });

  it('recomputes numerals and cadences from a corrected chord', () => {
    // vi → I turns V–vi (deceptive) into V–I (authentic).
    const out = reharmonize(DETECTED, correctChord(LOOP, 2, maj(7)));
    expect(out.numerals?.map((n) => n.numeral)).toEqual(['I', 'V', 'I', 'IV']);
    expect(out.cadences).toEqual([{ time: 2, type: 'authentic', from: 'V', to: 'I' }]);
  });

  it('drops the numeral of a chord set to no chord and breaks the cadence across it', () => {
    const out = reharmonize(DETECTED, correctChord(LOOP, 1, null));
    expect(out.numerals?.map((n) => n.numeral)).toEqual(['I', 'vi', 'IV']);
    expect(out.cadences).toEqual([]);
  });

  it('keeps the keys, tempo, beats and bars', () => {
    const out = reharmonize(DETECTED, correctChord(LOOP, 0, min(9)));
    expect(out.keys).toBe(DETECTED.keys);
    expect(out.tempo).toBe(120);
    expect(out.beats).toBe(DETECTED.beats);
    expect(out.downbeats).toBe(DETECTED.downbeats);
    expect(out.beatsPerBar).toBe(4);
    expect(out.barConfidence).toBe(0.6);
  });
});

describe('mergeRepeats', () => {
  it('joins runs of the same chord, and of no chord, keeping the first one', () => {
    const chords = [
      at(0, maj(7), 0.9),
      at(1, maj(7), 0.2),
      at(2, null),
      at(3, null),
      at(4, maj(2)),
    ];
    expect(mergeRepeats(chords)).toEqual([
      { start: 0, end: 2, chord: maj(7), confidence: 0.9 },
      { start: 2, end: 4, chord: null, confidence: 0.1 },
      at(4, maj(2)),
    ]);
  });

  it('keeps chords apart across a gap and across a change of quality', () => {
    const gap = [at(0, maj(7)), { ...at(2, maj(7)) }];
    expect(mergeRepeats(gap)).toHaveLength(2);
    expect(mergeRepeats([at(0, maj(7)), at(1, min(7))])).toHaveLength(2);
  });
});

describe('reharmonize after a correction leaves equal neighbours', () => {
  it('reads Em corrected to D (after D) as one V, not V then V', () => {
    const chords = correctChord(LOOP, 2, maj(2));
    const out = reharmonize(DETECTED, chords);
    expect(out.chords).toHaveLength(4);
    expect(out.numerals?.map((n) => [n.numeral, n.start, n.end])).toEqual([
      ['I', 0, 1],
      ['V', 1, 3],
      ['IV', 3, 4],
    ]);
  });
});

describe('correctKey', () => {
  it('sets one segment, keeps its span, marks it user-set and drops its rival', () => {
    const keys = [
      {
        start: 0,
        end: 4,
        tonic: 7,
        mode: 'major' as const,
        confidence: 0.1,
        rival: { tonic: 4, mode: 'minor' as const },
      },
      { start: 4, end: 8, tonic: 2, mode: 'major' as const },
    ];
    const out = correctKey(keys, 0, { tonic: 4, mode: 'minor' });
    expect(out[0]).toEqual({
      start: 0,
      end: 4,
      tonic: 4,
      mode: 'minor',
      confidence: 1,
      userSet: true,
    });
    expect(out[1]).toBe(keys[1]);
    expect(correctKey(keys, 5, { tonic: 0, mode: 'major' })).toEqual(keys);
  });

  it('recounts numerals from the corrected key', () => {
    const keys = correctKey(DETECTED.keys ?? [], 0, { tonic: 4, mode: 'minor' });
    const out = reharmonize({ ...DETECTED, keys }, LOOP);
    expect(out.numerals?.map((n) => n.numeral)).toEqual(['III', 'VII', 'i', 'VI']);
  });
});

const corrected = (...edits: [number, Chord][]) => {
  const chords = edits.reduce<ChordEstimate[]>((all, [i, c]) => correctChord(all, i, c), LOOP);
  return { ...DETECTED, chords };
};

describe('suggestKey', () => {
  it('offers the neighbour key that two corrected chords fit better', () => {
    const analysis = corrected([1, maj(5)], [2, min(9)]);
    // G, F, Am, C: F is not diatonic in G major, both are in C major (a fifth below).
    expect(suggestKey(analysis)).toEqual({
      index: 0,
      tonic: 0,
      mode: 'major',
      fits: 2,
      fitsNow: 1,
    });
  });

  it('needs two corrected chords, and none when they already fit', () => {
    expect(suggestKey(corrected([1, maj(5)]))).toBeUndefined();
    expect(suggestKey(corrected([1, maj(0)], [2, maj(2)]))).toBeUndefined();
  });

  it('leaves a key the listener set alone', () => {
    const analysis = corrected([1, maj(5)], [2, min(9)]);
    const keys = correctKey(analysis.keys ?? [], 0, { tonic: 7, mode: 'major' });
    expect(suggestKey({ ...analysis, keys })).toBeUndefined();
  });
});
