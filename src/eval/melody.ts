// Scores for detected notes and the melody line (ADR 0023), and the reference notes they are
// scored against: the synthetic set's arrangement, and GuitarSet's note annotations.
import type { NoteEvent } from '../core/notes.ts';
import { arrange } from '../testset/arrange.ts';
import { expandPiece, type Piece } from '../testset/score.ts';
import type { Jams } from './guitarset.ts';

/** An estimated note matches a reference note of the same MIDI pitch within this onset distance. */
export const NOTE_ONSET_WINDOW = 0.05;
/** Frame step for top-line accuracy, in seconds. */
export const TOP_LINE_HOP = 0.01;

export interface NoteScore {
  readonly reference: number;
  readonly estimated: number;
  readonly matched: number;
  readonly precision: number;
  readonly recall: number;
  readonly f: number;
}

/**
 * Note F-measure on onsets and pitch, offsets ignored (mir_eval's "onset only" note score): each
 * reference note matches at most one unmatched estimate of the same pitch, the nearest within
 * `window`.
 */
export function scoreNotes(
  reference: readonly NoteEvent[],
  estimated: readonly NoteEvent[],
  window = NOTE_ONSET_WINDOW,
): NoteScore {
  const used = new Set<number>();
  let matched = 0;
  for (const ref of reference) {
    let best = -1;
    let bestDistance = window + 1e-9;
    estimated.forEach((est, i) => {
      if (used.has(i) || est.pitch !== ref.pitch) return;
      const distance = Math.abs(est.start - ref.start);
      if (distance <= bestDistance) {
        best = i;
        bestDistance = distance;
      }
    });
    if (best >= 0) {
      used.add(best);
      matched++;
    }
  }
  return noteScore(reference.length, estimated.length, matched);
}

function noteScore(reference: number, estimated: number, matched: number): NoteScore {
  const precision = estimated ? matched / estimated : 0;
  const recall = reference ? matched / reference : 0;
  const f = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  return { reference, estimated, matched, precision, recall, f };
}

/** Pool note scores over pieces: precision and recall from summed counts. */
export function poolNoteScores(scores: readonly NoteScore[]): NoteScore {
  const sum = (key: 'reference' | 'estimated' | 'matched') =>
    scores.reduce((total, score) => total + score[key], 0);
  return noteScore(sum('reference'), sum('estimated'), sum('matched'));
}

function topAt(notes: readonly NoteEvent[], time: number): number {
  let top = -1;
  for (const n of notes) if (n.start <= time && n.end > time && n.pitch > top) top = n.pitch;
  return top;
}

export interface TopLineScore {
  /** Frames where the reference sounds a note. */
  readonly voiced: number;
  /** Of those, frames where the highest estimated note has the reference's highest pitch. */
  readonly correct: number;
  readonly accuracy: number;
}

/**
 * Top-line accuracy: the share of `TOP_LINE_HOP` frames with a reference note in which the highest
 * estimated note equals the highest reference note (raw pitch accuracy of the top voice).
 */
export function scoreTopLine(
  reference: readonly NoteEvent[],
  estimated: readonly NoteEvent[],
  hop = TOP_LINE_HOP,
): TopLineScore {
  const end = Math.max(0, ...reference.map((n) => n.end));
  let voiced = 0;
  let correct = 0;
  for (let frame = 0; frame * hop < end; frame++) {
    const time = frame * hop;
    const top = topAt(reference, time);
    if (top < 0) continue;
    voiced++;
    if (topAt(estimated, time) === top) correct++;
  }
  return { voiced, correct, accuracy: voiced ? correct / voiced : 0 };
}

/** Pool top-line scores over pieces, weighting each by its voiced frames. */
export function poolTopLine(scores: readonly TopLineScore[]): TopLineScore {
  const voiced = scores.reduce((total, s) => total + s.voiced, 0);
  const correct = scores.reduce((total, s) => total + s.correct, 0);
  return { voiced, correct, accuracy: voiced ? correct / voiced : 0 };
}

/** The notes a synthetic piece is rendered from, exactly. */
export function syntheticNotes(piece: Piece): NoteEvent[] {
  return arrange(piece, expandPiece(piece)).notes.map((n) => ({
    start: n.start,
    end: n.start + n.duration,
    pitch: n.midi,
    velocity: n.velocity,
  }));
}

/** GuitarSet's played notes (its `note_midi` annotations, one per string), pitch rounded. */
export function guitarSetNotes(jams: Jams): NoteEvent[] {
  return jams.annotations
    .filter((annotation) => annotation.namespace === 'note_midi')
    .flatMap((annotation) =>
      annotation.data.map((o) => ({
        start: o.time,
        end: o.time + o.duration,
        pitch: Math.round(Number(o.value)),
        velocity: 1,
      })),
    )
    .toSorted((a, b) => a.start - b.start || a.pitch - b.pitch);
}
