import { describe, expect, it } from 'vitest';
import type { NoteEvent } from '../core/notes.ts';
import { PIECES } from '../testset/pieces.ts';
import {
  guitarSetNotes,
  poolNoteScores,
  poolTopLine,
  scoreNotes,
  scoreTopLine,
  syntheticNotes,
} from './melody.ts';

const note = (start: number, end: number, pitch: number): NoteEvent => ({
  start,
  end,
  pitch,
  velocity: 1,
});

describe('scoreNotes', () => {
  it('matches pitch exactly and onsets within 50 ms, each estimate once', () => {
    const reference = [note(0, 1, 60), note(1, 2, 62), note(2, 3, 64)];
    const estimated = [
      note(0.04, 1, 60), // match
      note(1.06, 2, 62), // too late
      note(2, 3, 76), // wrong octave
      note(2.01, 3, 64), // match
      note(2.02, 3, 64), // duplicate, unmatched
    ];
    const score = scoreNotes(reference, estimated);
    expect(score.matched).toBe(2);
    expect(score.precision).toBeCloseTo(2 / 5);
    expect(score.recall).toBeCloseTo(2 / 3);
    expect(score.f).toBeCloseTo(0.5);
  });

  it('pools by counts and gives 0 for nothing', () => {
    expect(scoreNotes([], []).f).toBe(0);
    const pooled = poolNoteScores([
      scoreNotes([note(0, 1, 60)], [note(0, 1, 60)]),
      scoreNotes([note(0, 1, 60), note(1, 2, 60)], []),
    ]);
    expect(pooled).toMatchObject({ reference: 3, estimated: 1, matched: 1, precision: 1 });
  });
});

describe('scoreTopLine', () => {
  it('compares the highest notes frame by frame where the reference sounds', () => {
    const reference = [note(0, 1, 48), note(0, 1, 67), note(2, 3, 72)];
    // Right for the first second, silent where the reference rests, an octave low at the end.
    const estimated = [note(0, 1, 67), note(1, 2, 70), note(2, 3, 60)];
    const score = scoreTopLine(reference, estimated);
    expect(score.voiced).toBe(200);
    expect(score.correct).toBe(100);
    expect(poolTopLine([score, score]).accuracy).toBeCloseTo(0.5);
  });
});

describe('reference notes', () => {
  it('reads the synthetic arrangement in seconds', () => {
    const notes = syntheticNotes(PIECES[0]!);
    expect(notes.length).toBeGreaterThan(10);
    for (const n of notes) expect(n.end).toBeGreaterThan(n.start);
  });

  it("reads GuitarSet's note_midi annotations and ignores others", () => {
    const notes = guitarSetNotes({
      file_metadata: { title: 't', duration: 2 },
      annotations: [
        { namespace: 'chord', data: [{ time: 0, duration: 2, value: 'C:maj' }] },
        { namespace: 'note_midi', data: [{ time: 0.5, duration: 0.25, value: 64.2 }] },
        { namespace: 'note_midi', data: [{ time: 0.1, duration: 0.5, value: 59.7 }] },
      ],
    });
    expect(notes).toEqual([note(0.1, 0.6, 60), note(0.5, 0.75, 64)]);
  });
});
