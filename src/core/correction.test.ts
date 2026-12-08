import { describe, expect, it } from 'vitest';
import type { Analysis, ChordEstimate } from './analysis';
import type { Chord } from './chord';
import {
  correctBars,
  correctChord,
  correctFeel,
  correctKey,
  mergeRepeats,
  reharmonize,
  rescaleBeats,
  retimeBeats,
  suggestKey,
  tapGrid,
} from './correction';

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

// Twelve beats at 120 BPM, bars of four from the first beat.
const BEATS = Array.from({ length: 12 }, (_, i) => i / 2);
const BARRED: Analysis = {
  ...DETECTED,
  beats: BEATS,
  downbeats: [0, 2, 4],
  beatsPerBar: 4,
  barConfidence: 0.1,
};

describe('correctBars', () => {
  it('runs bars both ways from the beat nearest the anchor', () => {
    const out = correctBars(BARRED, { beatsPerBar: 3, anchor: 2.6 });
    expect(out.downbeats).toEqual([1, 2.5, 4, 5.5]);
    expect(out).toMatchObject({ beatsPerBar: 3, barConfidence: 1, barsUserSet: true });
  });

  it('keeps beats, tempo and chords', () => {
    const out = correctBars(BARRED, { beatsPerBar: 2, anchor: 0 });
    expect(out.downbeats).toEqual([0, 1, 2, 3, 4, 5]);
    expect(out.beats).toBe(BEATS);
    expect(out.tempo).toBe(120);
    expect(out.chords).toBe(LOOP);
  });

  it('changes nothing without beats', () => {
    const none: Analysis = { chords: LOOP };
    expect(correctBars(none, { beatsPerBar: 3, anchor: 0 })).toBe(none);
  });
});

describe('correctFeel', () => {
  it('sets the feel and marks it, keeping beats, tempo and bars', () => {
    const analysis: Analysis = {
      tempo: 66,
      beats: [0, 1, 2, 3],
      downbeats: [0],
      beatsPerBar: 4,
      feel: 'simple',
    };
    const compound = correctFeel(analysis, 'compound');
    expect(compound).toEqual({ ...analysis, feel: 'compound', feelUserSet: true });
    expect(correctFeel(compound, 'simple').feel).toBe('simple');
  });
});

describe('rescaleBeats', () => {
  it('halves on the phase that holds the first downbeat', () => {
    const offbeat = { ...BARRED, downbeats: [0.5, 2.5, 4.5] };
    const out = rescaleBeats(offbeat, 'half');
    expect(out.beats).toEqual([0.5, 1.5, 2.5, 3.5, 4.5, 5.5]);
    expect(out.tempo).toBeCloseTo(60, 9);
    expect(out.downbeats).toEqual([0.5, 4.5]);
    expect(out.beatsPerBar).toBe(4);
  });

  it('doubles with midpoints and rebuilds the bars from the first downbeat', () => {
    const out = rescaleBeats(BARRED, 'double');
    expect(out.beats).toHaveLength(23);
    expect(out.beats?.[1]).toBe(0.25);
    expect(out.tempo).toBeCloseTo(240, 9);
    expect(out.downbeats).toEqual([0, 1, 2, 3, 4, 5]);
    expect(out.chords).toBe(LOOP);
    expect(out.barsUserSet).toBe(true);
  });

  it('keeps the old tempo scaled when too few beats are left to measure it', () => {
    const short: Analysis = { tempo: 100, beats: [0, 0.6, 1.2] };
    expect(rescaleBeats(short, 'half')).toEqual({ tempo: 50, beats: [0, 1.2] });
  });

  it('changes nothing with fewer than two beats', () => {
    const one: Analysis = { tempo: 100, beats: [0] };
    expect(rescaleBeats(one, 'double')).toBe(one);
  });
});

describe('tapGrid', () => {
  it('reads the period and phase of steady taps', () => {
    const grid = tapGrid([10.1, 10.6, 11.1, 11.6, 12.1]);
    expect(grid?.period).toBeCloseTo(0.5, 9);
    expect(grid?.phase).toBeCloseTo(0.1, 9);
    expect(grid?.kept).toBe(5);
  });

  it('drops a stray tap and keeps the grid', () => {
    const grid = tapGrid([1, 1.5, 1.75, 2, 2.5, 3, 3.5].toReversed());
    expect(grid?.period).toBeCloseTo(0.5, 9);
    expect(grid?.phase).toBeCloseTo(0, 9);
    expect(grid?.kept).toBe(6);
  });

  it('averages jittery taps around the beat', () => {
    const grid = tapGrid([2.02, 2.49, 3.01, 3.48, 4.0]);
    expect(grid?.period).toBeCloseTo(0.5, 1);
    expect(Math.min(grid?.phase ?? 1, 0.5 - (grid?.phase ?? 1))).toBeLessThan(0.04);
  });

  it('needs four taps that agree', () => {
    expect(tapGrid([1, 1.5, 2])).toBeUndefined();
    expect(tapGrid([1, 1.5, 2.6, 4])).toBeUndefined();
    expect(tapGrid([3, 3, 3, 3])).toBeUndefined();
    expect(tapGrid([])).toBeUndefined();
  });
});

describe('retimeBeats', () => {
  it('lays a uniform grid over the recording at the tapped tempo', () => {
    // The tracker found 120 BPM; the listener taps 100 BPM (0.6 s), 0.2 s into each beat.
    const out = retimeBeats(BARRED, [3.2, 3.8, 4.4, 5]);
    expect(out.tempo).toBeCloseTo(100, 9);
    expect(out.beats?.[0]).toBeCloseTo(0.2, 9);
    const gaps = (out.beats ?? []).slice(1).map((b, i) => b - (out.beats?.[i] ?? 0));
    for (const gap of gaps) expect(gap).toBeCloseTo(0.6, 9);
    // To the end of the recording: the last beat, chord or tap.
    expect(out.beats?.at(-1)).toBeLessThanOrEqual(5.5);
    expect(out.beats?.at(-1)).toBeGreaterThan(5.5 - 0.6);
    expect(out.chords).toBe(BARRED.chords);
    expect(out.barsUserSet).toBe(true);
  });

  it('keeps beats per bar, the first bar on the beat nearest the old one', () => {
    const late = { ...BARRED, downbeats: [1.2, 3.2, 5.2] };
    const out = retimeBeats(late, [0.1, 0.7, 1.3, 1.9]);
    expect(out.beatsPerBar).toBe(4);
    expect(out.downbeats?.[0]).toBeCloseTo(1.3, 9);
    expect(out.downbeats?.[1]).toBeCloseTo(3.7, 9);
  });

  it('reads taps at half speed in media time as the recording tempo', () => {
    // At 50% a listener tapping every second of their time taps every 0.5 s of the recording.
    const out = retimeBeats(BARRED, [1, 1.5, 2, 2.5, 3]);
    expect(out.tempo).toBeCloseTo(120, 9);
  });

  it('changes nothing with too few taps', () => {
    expect(retimeBeats(BARRED, [1, 1.5, 2])).toBe(BARRED);
    expect(retimeBeats(BARRED, [1, 1.5, 2.6, 4])).toBe(BARRED);
  });
});
