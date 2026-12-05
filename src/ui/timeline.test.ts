import { describe, expect, it } from 'vitest';
import type { ChordEstimate } from '@/core/analysis.ts';
import type { ChordQuality } from '@/core/chord.ts';
import type { KeyOf, NumeralEstimate } from '@/core/harmony.ts';
import {
  barLines,
  blockIndexAt,
  cadenceMarks,
  chordName,
  editorChordName,
  editorRootNames,
  flatsAt,
  focusMove,
  formatClock,
  keyBands,
  layoutBlocks,
  layoutMelody,
  pitchName,
  sectionBands,
  timelineLength,
  usesFlats,
} from './timeline.ts';

const chord = (start: number, end: number, root: number, quality: ChordQuality): ChordEstimate => ({
  start,
  end,
  chord: { root, quality },
});
const rest = (start: number, end: number): ChordEstimate => ({ start, end, chord: null });

const C_MAJOR: KeyOf = { tonic: 0, tonality: 'major' };
const F_MAJOR: KeyOf = { tonic: 5, tonality: 'major' };

const numeral = (c: ChordEstimate, name: string, key: KeyOf = C_MAJOR): NumeralEstimate => {
  if (!c.chord) throw new Error('no chord');
  return { start: c.start, end: c.end, chord: c.chord, key, numeral: name, function: 'diatonic' };
};

describe('chordName', () => {
  it('writes each quality the way a lead sheet does', () => {
    const names = (
      ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4', '7', 'maj7', 'min7', 'dim7', 'hdim7'] as const
    ).map((quality) => chordName({ root: 0, quality }));
    expect(names).toEqual([
      'C',
      'Cm',
      'C°',
      'C+',
      'Csus2',
      'Csus4',
      'C7',
      'Cmaj7',
      'Cm7',
      'C°7',
      'Cø7',
    ]);
  });

  it('spells black-key roots with sharps or flats, and no chord as N.C.', () => {
    expect(chordName({ root: 10, quality: 'maj' })).toBe('A#');
    expect(chordName({ root: 10, quality: 'maj' }, true)).toBe('Bb');
    expect(chordName({ root: 3, quality: 'min7' }, true)).toBe('Ebm7');
    expect(chordName(null)).toBe('N.C.');
  });
});

describe('usesFlats', () => {
  it('follows the key signature, minors by their relative major', () => {
    expect(usesFlats(F_MAJOR)).toBe(true);
    expect(usesFlats({ tonic: 2, tonality: 'minor' })).toBe(true); // D minor, one flat
    expect(usesFlats({ tonic: 7, tonality: 'major' })).toBe(false);
    expect(usesFlats({ tonic: 4, tonality: 'minor' })).toBe(false); // E minor, one sharp
    expect(usesFlats(undefined)).toBe(false);
  });
});

describe('flatsAt', () => {
  it('follows the key segment at the time, falling back to the last one', () => {
    const keys = [
      { start: 0, end: 10, tonic: 7, mode: 'major' as const },
      { start: 10, end: 20, tonic: 2, mode: 'dorian' as const },
    ];
    expect(flatsAt(keys, 5)).toBe(false);
    expect(flatsAt(keys, 15)).toBe(true);
    expect(flatsAt(keys, 25)).toBe(true);
    expect(flatsAt(undefined, 0)).toBe(false);
  });
});

describe('editorRootNames', () => {
  const keys = [
    { start: 0, end: 10, tonic: 0, mode: 'major' as const },
    { start: 10, end: 20, tonic: 9, mode: 'minor' as const },
  ];

  it('spells each root by its numeral in the key at the time, as the timeline spells chords', () => {
    expect(editorRootNames(keys, 5)).toEqual([
      'C',
      'Db',
      'D',
      'Eb',
      'E',
      'F',
      'F#',
      'G',
      'Ab',
      'A',
      'Bb',
      'B',
    ]);
    expect(editorRootNames(keys, 15)).toEqual([
      'C',
      'C#',
      'D',
      'D#',
      'E',
      'F',
      'F#',
      'G',
      'G#',
      'A',
      'Bb',
      'B',
    ]);
    expect(editorRootNames(undefined, 0)[3]).toBe('D#');
  });

  it('names a chord the same way, whatever its quality', () => {
    expect(editorChordName({ root: 3, quality: 'min7' }, keys, 5)).toBe('Ebm7');
    expect(editorChordName({ root: 8, quality: 'maj' }, keys, 15)).toBe('G#');
    expect(editorChordName(null, keys, 5)).toBe('N.C.');
  });
});

describe('timelineLength', () => {
  const chords = [chord(0, 2, 0, 'maj'), chord(2, 4, 7, 'maj')];

  it('uses the audio duration when it is known and at least the chords', () => {
    expect(timelineLength(chords, 5)).toBe(5);
  });

  it('falls back to the last chord end', () => {
    expect(timelineLength(chords, undefined)).toBe(4);
    expect(timelineLength(chords, Number.NaN)).toBe(4);
    expect(timelineLength(chords, 3)).toBe(4);
    expect(timelineLength([], undefined)).toBe(0);
  });
});

describe('layoutBlocks', () => {
  it("carries each chord's confidence and level, and none when the chord has none", () => {
    const chords = [
      { ...chord(0, 2, 0, 'maj'), confidence: 0.9 },
      { ...chord(2, 4, 7, 'maj'), confidence: 0.1 },
      chord(4, 6, 9, 'min'),
    ];
    const blocks = layoutBlocks(chords, [], 6);
    expect(blocks.map((b) => [b.confidence, b.level])).toEqual([
      [0.9, 'high'],
      [0.1, 'low'],
      [undefined, undefined],
    ]);
  });

  it('sizes blocks by duration and puts each numeral under its chord', () => {
    const chords = [
      chord(0, 2, 0, 'maj'),
      rest(2, 3),
      chord(3, 5, 7, 'maj'),
      chord(5, 8, 9, 'min'),
    ];
    const numerals = [numeral(chords[0]!, 'I'), numeral(chords[2]!, 'V')];
    const blocks = layoutBlocks(chords, numerals, 10);
    expect(blocks.map((b) => [b.left, b.width])).toEqual([
      [0, 0.2],
      [0.2, 0.1],
      [0.3, 0.2],
      [0.5, 0.3],
    ]);
    expect(blocks.map((b) => [b.name, b.numeral])).toEqual([
      ['C', 'I'],
      ['N.C.', undefined],
      ['G', 'V'],
      ['Am', undefined],
    ]);
    expect(blocks[0]?.function).toBe('diatonic');
  });

  it('spells chords with flats in a flat key', () => {
    const chords = [chord(0, 1, 10, 'maj')];
    expect(layoutBlocks(chords, [numeral(chords[0]!, 'IV', F_MAJOR)], 1)[0]?.name).toBe('Bb');
  });

  it('spells a chord with no numeral from the key at its time', () => {
    const keys = [{ start: 0, end: 2, tonic: 5, mode: 'major' as const }];
    // A diminished triad on Bb has no major/minor numeral; in F major it is still Bb, not A#.
    expect(layoutBlocks([chord(0, 1, 10, 'dim')], [], 2, keys)[0]?.name).toBe('Bb°');
    expect(layoutBlocks([chord(0, 1, 10, 'dim')], [], 2)[0]?.name).toBe('A#°');
  });

  it('marks a block that holds on the numeral before it, spelled like that chord', () => {
    const chords = [chord(0, 1, 10, 'maj'), chord(1, 2, 10, 'maj'), chord(2, 3, 0, 'maj')];
    const held = { ...numeral(chords[0]!, 'IV', F_MAJOR), end: 2 };
    const blocks = layoutBlocks(chords, [held, numeral(chords[2]!, 'V', F_MAJOR)], 3);
    expect(blocks.map((b) => [b.name, b.numeral, b.continues])).toEqual([
      ['Bb', 'IV', undefined],
      ['Bb', undefined, true],
      ['C', 'V', undefined],
    ]);
  });

  it('lays out nothing on an empty timeline', () => {
    expect(layoutBlocks([chord(0, 0, 0, 'maj')], [], 0)).toEqual([]);
  });
});

describe('layoutBlocks and user-set chords', () => {
  it('flags a chord the listener set, and only that one', () => {
    const chords = [
      chord(0, 2, 0, 'maj'),
      { ...chord(2, 4, 7, 'maj'), confidence: 1, userSet: true },
    ];
    const blocks = layoutBlocks(chords, [], 4);
    expect(blocks[0]?.userSet).toBeUndefined();
    expect(blocks[1]).toMatchObject({ userSet: true, level: 'high' });
  });
});

describe('focusMove', () => {
  it('steps with the arrows and stops at the ends', () => {
    expect(focusMove('ArrowRight', 0, 3)).toBe(1);
    expect(focusMove('ArrowRight', 2, 3)).toBe(2);
    expect(focusMove('ArrowLeft', 0, 3)).toBe(0);
    expect(focusMove('ArrowLeft', 2, 3)).toBe(1);
  });

  it('jumps to the ends with Home and End, and ignores other keys', () => {
    expect(focusMove('Home', 2, 3)).toBe(0);
    expect(focusMove('End', 0, 3)).toBe(2);
    expect(focusMove('Enter', 1, 3)).toBeUndefined();
    expect(focusMove('ArrowRight', 0, 0)).toBeUndefined();
  });
});

describe('blockIndexAt', () => {
  const blocks = [
    { start: 0, end: 1 },
    { start: 1, end: 2.5 },
    { start: 3, end: 4 },
  ];

  it('finds the block sounding at a time, start inclusive and end exclusive', () => {
    expect(blockIndexAt(blocks, 0)).toBe(0);
    expect(blockIndexAt(blocks, 0.99)).toBe(0);
    expect(blockIndexAt(blocks, 1)).toBe(1);
    expect(blockIndexAt(blocks, 3.5)).toBe(2);
  });

  it('gives -1 in a gap, before the first block or after the last', () => {
    expect(blockIndexAt(blocks, 2.7)).toBe(-1);
    expect(blockIndexAt(blocks, -1)).toBe(-1);
    expect(blockIndexAt(blocks, 4)).toBe(-1);
    expect(blockIndexAt([], 0)).toBe(-1);
  });
});

describe('cadenceMarks', () => {
  it('places each cadence at its arrival and names it in words', () => {
    const marks = cadenceMarks(
      [
        { time: 2, type: 'authentic', from: 'V', to: 'I' },
        { time: 6, type: 'deceptive', from: 'V', to: 'vi' },
      ],
      8,
    );
    expect(marks).toEqual([
      { time: 2, left: 0.25, type: 'authentic', label: 'Authentic cadence, V to I' },
      { time: 6, left: 0.75, type: 'deceptive', label: 'Deceptive cadence, V to vi' },
    ]);
    expect(cadenceMarks([{ time: 0, type: 'plagal', from: 'IV', to: 'I' }], 0)).toEqual([]);
  });
});

describe('formatClock', () => {
  it('writes minutes and seconds', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(9.9)).toBe('0:09');
    expect(formatClock(65)).toBe('1:05');
    expect(formatClock(Number.NaN)).toBe('0:00');
    expect(formatClock(-3)).toBe('0:00');
  });
});

describe('sectionBands', () => {
  it('places sections, counts repeats and colours each label', () => {
    const bands = sectionBands(
      [
        { start: 0, end: 16, label: 'A' },
        { start: 16, end: 32, label: 'B' },
        { start: 32, end: 48, label: 'A' },
        { start: 48, end: 64, label: 'C' },
      ],
      64,
    );
    expect(bands.map((b) => [b.left, b.width, b.label, b.occurrence, b.colour])).toEqual([
      [0, 0.25, 'A', 1, 0],
      [0.25, 0.25, 'B', 1, 1],
      [0.5, 0.25, 'A', 2, 0],
      [0.75, 0.25, 'C', 1, 2],
    ]);
    expect(bands[2]?.description).toBe('Section A, second time, 0:32 to 0:48');
    expect(bands[1]?.description).toBe('Section B, 0:16 to 0:32');
  });

  it('clips to the timeline and drops what lies past it', () => {
    const bands = sectionBands(
      [
        { start: 0, end: 10, label: 'A' },
        { start: 10, end: 20, label: 'B' },
      ],
      8,
    );
    expect(bands).toHaveLength(1);
    expect(bands[0]?.width).toBe(1);
    expect(sectionBands([{ start: 0, end: 1, label: 'A' }], 0)).toEqual([]);
  });
});

describe('keyBands', () => {
  it('places each key, names how it relates to the one before and links its explanation', () => {
    const bands = keyBands(
      [
        { start: 0, end: 20, tonic: 0, mode: 'major', confidence: 0.9 },
        { start: 20, end: 30, tonic: 7, mode: 'major', confidence: 0.1 },
        { start: 30, end: 50, tonic: 4, mode: 'minor', confidence: 0.1, userSet: true },
      ],
      40,
    );
    expect(bands.map((b) => [b.left, b.width, b.name, b.relation, b.explanationId])).toEqual([
      [0, 0.5, 'C major', undefined, 'key:0'],
      [0.5, 0.25, 'G major', 'dominant', 'modulation:1'],
      [0.75, 0.25, 'E minor', 'relative minor', 'modulation:2'],
    ]);
    expect(bands.map((b) => b.description)).toEqual([
      'C major from 0:00 to 0:20',
      'G major from 0:20 to 0:30, the dominant key of C major, uncertain',
      'E minor from 0:30 to 0:40, the relative minor of G major, set by you',
    ]);
    expect(bands.map((b) => [b.tentative, b.userSet])).toEqual([
      [false, false],
      [true, false],
      [false, true],
    ]);
  });

  it('joins a key to an equal one before it and drops keys past the end', () => {
    const bands = keyBands(
      [
        { start: 0, end: 10, tonic: 2, mode: 'major' },
        { start: 10, end: 20, tonic: 2, mode: 'major' },
        { start: 20, end: 30, tonic: 3, mode: 'major' },
        { start: 30, end: 40, tonic: 5, mode: 'major' },
      ],
      30,
    );
    expect(bands.map((b) => [b.start, b.end, b.name, b.relation, b.explanationId])).toEqual([
      [0, 20, 'D major', undefined, 'key:0'],
      [20, 30, 'Eb major', 'half step up', 'modulation:2'],
    ]);
    expect(bands[1]?.description).toBe('Eb major from 0:20 to 0:30, a half step up from D major');
    expect(keyBands([], 10)).toEqual([]);
    expect(keyBands([{ start: 0, end: 1, tonic: 0, mode: 'major' }], 0)).toEqual([]);
  });
});

const note = (start: number, end: number, pitch: number) => ({ start, end, pitch, velocity: 1 });

describe('melody lane', () => {
  it('names pitches with their octave, sharps or flats', () => {
    expect(pitchName(60)).toBe('C4');
    expect(pitchName(70)).toBe('A#4');
    expect(pitchName(70, true)).toBe('Bb4');
    expect(pitchName(47)).toBe('B2');
  });

  it('places notes by time and pitch, spelled for the key at their time, clipped to the timeline', () => {
    const keys = [
      { start: 0, end: 5, tonic: 7, mode: 'major' as const },
      { start: 5, end: 10, tonic: 5, mode: 'major' as const },
    ];
    const layout = layoutMelody(
      [note(0, 1, 62), note(1, 2, 70), note(6, 7, 70), note(9, 12, 74), note(12, 13, 80)],
      10,
      keys,
    );
    expect(layout.notes.map((n) => [n.left, n.width, n.top, n.name])).toEqual([
      [0, 0.1, 1, 'D4'],
      [0.1, 0.1, 1 / 3, 'A#4'],
      [0.6, 0.1, 1 / 3, 'Bb4'],
      [0.9, 0.1, 0, 'D5'],
    ]);
    expect(layout.description).toBe('4 notes from D4 to D5');
  });

  it('centres a line on one pitch and handles no notes', () => {
    const one = layoutMelody([note(0, 1, 64)], 4);
    expect(one.notes[0]?.top).toBe(0.5);
    expect(one.description).toBe('1 note on E4');
    expect(layoutMelody([], 4)).toEqual({ notes: [], description: 'No melody notes found' });
  });
});

describe('barLines', () => {
  it('places a numbered line at each downbeat inside the timeline', () => {
    expect(barLines([1, 3, 5], 10)).toEqual([
      { time: 1, left: 0.1, number: 1 },
      { time: 3, left: 0.3, number: 2 },
      { time: 5, left: 0.5, number: 3 },
    ]);
  });

  it('leaves out downbeats past the end but keeps the numbering', () => {
    expect(barLines([2, 6, 12], 10).map((line) => line.number)).toEqual([1, 2]);
  });

  it('gives nothing without downbeats or length', () => {
    expect(barLines(undefined, 10)).toEqual([]);
    expect(barLines([1, 2], 0)).toEqual([]);
  });
});
