import { describe, expect, it } from 'vitest';
import { allCards, exampleChords } from '@/core/cards.ts';
import { EXAMPLE_BAR_SECONDS, EXAMPLE_BPM, exampleNotes, exampleSeconds } from './example.ts';

const authentic = allCards().find((card) => card.id === 'cadence-authentic');
if (!authentic) throw new Error('no authentic cadence card');
const chords = exampleChords(authentic.example);

describe('exampleNotes', () => {
  it('plays a chord per bar at 90 BPM', () => {
    expect(EXAMPLE_BPM).toBe(90);
    expect(EXAMPLE_BAR_SECONDS).toBeCloseTo(8 / 3);
    const starts = [...new Set(exampleNotes(chords).map((note) => note.start))];
    expect(starts).toHaveLength(4);
    starts.forEach((start, index) => expect(start).toBeCloseTo(index * EXAMPLE_BAR_SECONDS));
    expect(exampleSeconds(chords)).toBeCloseTo(4 * EXAMPLE_BAR_SECONDS);
  });

  it('voices each chord bass first and holds it for its beats', () => {
    // I IV V7 I in C: the V7 bar is G2 under G3 B3 D4 F4.
    const g7 = exampleNotes(chords).filter((note) => note.start > 2 * EXAMPLE_BAR_SECONDS - 0.01);
    expect(g7.slice(0, 5).map((note) => note.pitch)).toEqual([43, 55, 59, 62, 65]);
    expect(g7[0]?.velocity).toBeGreaterThan(g7[1]?.velocity ?? 1);
    for (const note of g7) expect(note.seconds).toBeCloseTo(EXAMPLE_BAR_SECONDS);
  });

  it('honours a chord length in beats', () => {
    const short = exampleChords({ key: 'C major', numerals: 'I:2 V:2', caption: '' });
    expect(exampleSeconds(short)).toBeCloseTo(EXAMPLE_BAR_SECONDS);
    expect(exampleNotes(short).at(-1)?.start).toBeCloseTo(EXAMPLE_BAR_SECONDS / 2);
  });
});
