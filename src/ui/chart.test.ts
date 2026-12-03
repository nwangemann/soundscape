import { describe, expect, it } from 'vitest';
import type { Analysis, ChordEstimate } from '@/core/analysis.ts';
import type { ChordQuality } from '@/core/chord.ts';
import type { KeyOf, NumeralEstimate } from '@/core/harmony.ts';
import { cadenceTag, chordChart, exportFileName, isRepeat } from './chart.ts';

const C_MAJOR: KeyOf = { tonic: 0, tonality: 'major' };
const chord = (
  start: number,
  end: number,
  root: number,
  quality: ChordQuality = 'maj',
  extra = {},
): ChordEstimate => ({
  start,
  end,
  chord: { root, quality },
  ...extra,
});
const numeral = (c: ChordEstimate, name: string): NumeralEstimate => {
  if (!c.chord) throw new Error('no chord');
  return {
    start: c.start,
    end: c.end,
    chord: c.chord,
    key: C_MAJOR,
    numeral: name,
    function: 'diatonic',
  };
};
const rest = (start: number, end: number): ChordEstimate => ({ start, end, chord: null });
const beats = (n: number) => Array.from({ length: n }, (_, i) => i);

describe('chordChart', () => {
  const C = chord(0, 4, 0);
  const F = chord(4, 6, 5, 'maj', { confidence: 0.1 });
  const G = chord(6, 8, 7);
  const C2 = chord(8, 12, 0);
  const F2 = chord(8, 10, 5);
  const G2 = chord(10, 12, 7);

  it('lists chords with numerals, beats and cadences, one row per section', () => {
    const analysis: Analysis = {
      chords: [C, F, G, C2],
      numerals: [numeral(C, 'I'), numeral(F, 'IV'), numeral(G, 'V'), numeral(C2, 'I')],
      cadences: [{ time: 8, type: 'authentic', from: 'V', to: 'I' }],
      beats: beats(12),
      sections: [
        { start: 0, end: 6, label: 'A' },
        { start: 6, end: 12, label: 'A' },
      ],
    };
    const rows = chordChart(analysis);
    expect(rows.map((r) => r.label)).toEqual(['A', 'A 2']);
    expect(rows[0]?.cells.map((c) => [c.name, c.numeral, c.beats])).toEqual([
      ['C', 'I', 4],
      ['F', 'IV', 2],
    ]);
    expect(rows[0]?.cells[1]?.unsure).toBe(true);
    expect(rows[1]?.cells.map((c) => c.cadence)).toEqual([undefined, 'authentic']);
  });

  it('joins a chord held across a correction into one cell, and has one row without sections', () => {
    const D = chord(4, 8, 0, 'maj', { userSet: true });
    const analysis: Analysis = {
      chords: [C, D],
      numerals: [{ ...numeral(C, 'I'), end: 8 }],
    };
    expect(chordChart(analysis)).toEqual([
      { cells: [{ start: 0, end: 8, name: 'C', numeral: 'I', userSet: true }] },
    ]);
  });

  it('puts chords before the first section or after the last in the nearest row', () => {
    const rows = chordChart({
      chords: [C, F, G],
      sections: [{ start: 2, end: 6, label: 'A' }],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.cells.map((c) => c.name)).toEqual(['C', 'F', 'G']);
  });

  it('leaves out silence before the first chord and after the last, but not inside', () => {
    const rows = chordChart({
      chords: [rest(0, 1), chord(1, 2, 0), rest(2, 3), chord(3, 4, 7), rest(4, 5)],
    });
    expect(rows[0]?.cells.map((c) => c.name)).toEqual(['C', 'N.C.', 'G']);
  });

  it('lays each row out in bars, with a repeat for a bar held on the chord before', () => {
    // 4/4 at one beat a second: C for bars 1 and 2, F and G in bar 3, C in bar 4.
    const long = chord(0, 8, 0);
    const end = chord(12, 16, 0);
    const analysis: Analysis = {
      chords: [long, F2, G2, end],
      beats: beats(16),
      downbeats: [0, 4, 8, 12],
      beatsPerBar: 4,
    };
    const [row] = chordChart(analysis);
    expect(
      row?.bars?.map((bar) => [bar.number, bar.cells.map((c) => (isRepeat(c) ? '%' : c.name))]),
    ).toEqual([
      [1, ['C']],
      [2, ['%']],
      [3, ['F', 'G']],
      [4, ['C']],
    ]);
  });

  it('puts chords before the first downbeat in a pickup bar 0, and splits bars by section', () => {
    const pickup = chord(0, 2, 7);
    const one = chord(2, 6, 0);
    const two = chord(6, 10, 5);
    const rows = chordChart({
      chords: [pickup, one, two],
      downbeats: [2, 6],
      sections: [
        { start: 0, end: 6, label: 'A' },
        { start: 6, end: 10, label: 'B' },
      ],
    });
    expect(rows.map((row) => row.bars?.map((bar) => bar.number))).toEqual([[0, 1], [2]]);
  });

  it('keeps the plain layout without downbeats', () => {
    expect(chordChart({ chords: [C, F, G] })[0]?.bars).toBeUndefined();
  });

  it('is empty without chords', () => {
    expect(chordChart({})).toEqual([]);
  });
});

describe('cadenceTag', () => {
  it('names each cadence in a word', () => {
    expect(cadenceTag('half')).toBe('Half');
    expect(cadenceTag('authentic')).toBe('Authentic');
  });
});

describe('exportFileName', () => {
  it('replaces the extension with the suffix', () => {
    expect(exportFileName('song.final.flac', 'chords.mid')).toBe('song.final-chords.mid');
    expect(exportFileName('.hidden', 'chords.mid')).toBe('.hidden-chords.mid');
    expect(exportFileName('', 'chords.mid')).toBe('soundscape-chords.mid');
  });
});
