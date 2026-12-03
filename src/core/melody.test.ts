import { describe, expect, it } from 'vitest';
import { melodyLine, removeOvertones, skyline } from './melody.ts';
import type { NoteEvent } from './notes.ts';

const note = (start: number, end: number, pitch: number, velocity = 0.8): NoteEvent => ({
  start,
  end,
  pitch,
  velocity,
});
const pitches = (notes: readonly NoteEvent[]) => notes.map((n) => n.pitch);

describe('removeOvertones', () => {
  it('drops a quieter octave, twelfth or double octave that starts with a note and sits inside it', () => {
    const c4 = note(0, 1, 60, 0.9);
    expect(
      pitches(
        removeOvertones([
          c4,
          note(0.01, 0.9, 72, 0.4),
          note(0, 1, 79, 0.3),
          note(0.02, 1, 84, 0.2),
        ]),
      ),
    ).toEqual([60]);
  });

  it('keeps a louder upper octave, a late one, a short-covering one and other intervals', () => {
    const c4 = note(0, 1, 60, 0.5);
    const kept = [
      note(0, 1, 72, 0.9), // louder than the C4
      note(0.3, 1, 72, 0.2), // starts later
      note(0, 3, 72, 0.2), // outlasts the C4 by far
      note(0, 1, 67, 0.2), // a fifth, not an overtone interval
      note(0, 1, 79, 0.4), // a chord tone a twelfth up, nearly as loud as the C4
    ];
    expect(removeOvertones([c4, ...kept])).toEqual([c4, ...kept]);
  });
});

describe('skyline', () => {
  it('keeps the top of a block chord and cuts each note at the next one', () => {
    const line = skyline([
      note(0, 1, 48),
      note(0, 1, 64),
      note(0, 1, 67),
      note(1, 2, 50),
      note(1, 2, 65),
      note(1.5, 2, 72),
    ]);
    expect(line).toEqual([note(0, 1, 67), note(1, 1.5, 65), note(1.5, 2, 72)]);
  });

  it('skips a note that starts under a sounding higher one, and does not resume it', () => {
    // A held C5 over a moving bass; the bass is never the top note while the C5 sounds.
    const line = skyline([note(0, 2, 72), note(0.5, 2.5, 48), note(1, 1.4, 50)]);
    expect(line).toEqual([note(0, 2, 72)]);
  });

  it('treats a strum (onsets a few ms apart) as one onset, so the top string wins', () => {
    const line = skyline([note(0, 1, 52), note(0.01, 1, 59), note(0.02, 1, 64), note(0.03, 1, 55)]);
    // The low strings join first, but each is cut to a sliver by the next and dropped.
    expect(pitches(line)).toEqual([64]);
  });

  it('lets a repeated note restart the line', () => {
    expect(skyline([note(0, 1, 60), note(0.5, 1, 60)])).toEqual([
      note(0, 0.5, 60),
      note(0.5, 1, 60),
    ]);
  });
});

describe('melodyLine', () => {
  it('removes overtones before taking the skyline, so the octave does not become the melody', () => {
    const line = melodyLine([note(0, 1, 60, 0.9), note(0, 1, 72, 0.3), note(1, 2, 62, 0.9)]);
    expect(pitches(line)).toEqual([60, 62]);
  });

  it('drops blips shorter than the minimum', () => {
    expect(pitches(melodyLine([note(0, 1, 60), note(0.5, 0.55, 80)]))).toEqual([60]);
  });

  it('returns nothing for no notes', () => {
    expect(melodyLine([])).toEqual([]);
  });
});
