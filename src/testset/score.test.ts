import { describe, expect, it } from 'vitest';
import { expandPiece, LEAD_IN_SECONDS, TAIL_SECONDS, type Piece } from './score';

const piece = (overrides: Partial<Piece>): Piece => ({
  id: 'test',
  title: 'Test',
  style: 'pop',
  bpm: 120,
  beatsPerBar: 4,
  texture: 'block',
  drums: false,
  sections: [{ key: 'C major', chords: 'I V' }],
  ...overrides,
});

describe('expandPiece', () => {
  it('times chords bar by bar after the lead-in', () => {
    const truth = expandPiece(piece({}));
    expect(truth.chords.map((c) => [c.start, c.end, c.label, c.numeral])).toEqual([
      [LEAD_IN_SECONDS, LEAD_IN_SECONDS + 2, 'C:maj', 'I'],
      [LEAD_IN_SECONDS + 2, LEAD_IN_SECONDS + 4, 'G:maj', 'V'],
    ]);
    expect(truth.beats).toHaveLength(8);
    expect(truth.downbeats).toEqual([LEAD_IN_SECONDS, LEAD_IN_SECONDS + 2]);
    expect(truth.duration).toBe(LEAD_IN_SECONDS + 4 + TAIL_SECONDS);
  });

  it('honours chord lengths in beats and repeats', () => {
    const truth = expandPiece(
      piece({ sections: [{ key: 'C major', chords: 'ii:2 V7:2', repeat: 2 }] }),
    );
    expect(truth.chords.map((c) => c.label)).toEqual(['D:min', 'G:7', 'D:min', 'G:7']);
    expect(truth.chords.at(-1)?.end).toBe(LEAD_IN_SECONDS + 4);
  });

  it('makes one key segment per key change and merges repeated keys', () => {
    const truth = expandPiece(
      piece({
        sections: [
          { key: 'C major', chords: 'I' },
          { key: 'C major', chords: 'V' },
          { key: 'G major', chords: 'I' },
        ],
      }),
    );
    expect(truth.keys.map((k) => [k.name, k.start, k.end])).toEqual([
      ['C major', LEAD_IN_SECONDS, LEAD_IN_SECONDS + 4],
      ['G major', LEAD_IN_SECONDS + 4, LEAD_IN_SECONDS + 6],
    ]);
  });

  it('marks held chords without drums as having no audible beat', () => {
    expect(expandPiece(piece({})).beatAudible).toBe(false);
    expect(expandPiece(piece({ drums: true })).beatAudible).toBe(true);
    expect(expandPiece(piece({ texture: 'pulse' })).beatAudible).toBe(true);
  });

  it('rejects bad chord lengths', () => {
    expect(() => expandPiece(piece({ sections: [{ key: 'C major', chords: 'I:0' }] }))).toThrow(
      RangeError,
    );
  });
});
