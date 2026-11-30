import { describe, expect, it } from 'vitest';
import { guitarSetTruth, parseHarte, type Jams } from './guitarset';

const jams: Jams = {
  file_metadata: { title: '00_BN1-129-Eb_comp', duration: 4 },
  annotations: [
    {
      namespace: 'beat_position',
      data: [0, 1, 2, 3].map((time, i) => ({
        time,
        duration: 0,
        value: { position: (i % 2) + 1, num_beats: 2 },
      })),
    },
    { namespace: 'tempo', data: [{ time: 0, duration: 4, value: 60 }] },
    {
      namespace: 'chord',
      data: [
        { time: 0, duration: 2, value: 'A#:7' },
        { time: 2, duration: 2, value: 'D#:maj' },
      ],
    },
    {
      namespace: 'chord',
      data: [{ time: 0, duration: 4, value: 'A#:sus4(b7)/1' }],
    },
    { namespace: 'key_mode', data: [{ time: 0, duration: 4, value: 'Eb:major' }] },
  ],
};

describe('parseHarte', () => {
  it('reads roots with accidentals, drops the bass and keeps "N"', () => {
    expect(parseHarte('D#:min')).toEqual({ root: 3, quality: 'min' });
    expect(parseHarte('Bb:7/3')).toEqual({ root: 10, quality: '7' });
    expect(parseHarte('N')).toBeNull();
    expect(() => parseHarte('C:maj6')).toThrow(RangeError);
  });
});

describe('guitarSetTruth', () => {
  it('takes the lead-sheet chords, the key, beats and style from a JAMS file', () => {
    const truth = guitarSetTruth(jams);
    expect(truth.style).toBe('bossa-nova');
    expect(truth.bpm).toBe(60);
    expect(truth.beatsPerBar).toBe(2);
    expect(truth.downbeats).toEqual([0, 2]);
    expect(truth.keys).toEqual([{ start: 0, end: 4, name: 'D# major', tonic: 3, mode: 'major' }]);
    expect(truth.chords.map((c) => [c.label, c.numeral])).toEqual([
      ['A#:7', 'V'],
      ['D#:maj', 'I'],
    ]);
  });
});
