// One melody line from detected notes (ADR 0023): Basic Pitch hears every sounding note, chords
// and overtones included; a listener follows the top one. Pure post-processing, kept apart from
// inference so it runs and is tested in Node.
import type { NoteEvent } from './notes.ts';

export interface MelodyOptions {
  /** Notes shorter than this, in seconds, are dropped (before and after the skyline cut). */
  readonly minDuration: number;
  /** Onsets closer than this, in seconds, count as together. */
  readonly onsetWindow: number;
  /**
   * Intervals above a louder note, in semitones, that read as its overtone when they start with
   * it and sound within it: the octave, the octave and fifth, two octaves.
   */
  readonly overtoneIntervals: readonly number[];
  /** Share of the upper note's length the lower note must cover for it to be an overtone. */
  readonly overtoneCover: number;
  /** An overtone is at most this loud relative to the note under it. */
  readonly overtoneLoudness: number;
}

/**
 * Tuned on the synthetic set and 180 GuitarSet solos (ADR 0023). Real chord tones often sit an
 * octave or a twelfth over a slightly louder bass (median loudness ratio about 1), while Basic
 * Pitch's octave ghosts are about half as loud; allowing any quieter note as an overtone cut the
 * synthetic top line from 88% to 64%.
 */
export const MELODY_DEFAULTS: MelodyOptions = {
  minDuration: 0.1,
  onsetWindow: 0.1,
  overtoneIntervals: [12, 19, 24],
  overtoneCover: 0.8,
  overtoneLoudness: 0.7,
};

const byOnset = (a: NoteEvent, b: NoteEvent) => a.start - b.start || b.pitch - a.pitch;

function overlap(a: NoteEvent, b: NoteEvent): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}

/**
 * Drop notes that are overtones of a lower note: at one of `overtoneIntervals` above it, starting
 * within `onsetWindow` of it, at most `overtoneLoudness` as loud, and inside it for at least
 * `overtoneCover` of their length.
 */
export function removeOvertones(
  notes: readonly NoteEvent[],
  options: MelodyOptions = MELODY_DEFAULTS,
): NoteEvent[] {
  return notes.filter(
    (upper) =>
      !notes.some(
        (lower) =>
          options.overtoneIntervals.includes(upper.pitch - lower.pitch) &&
          Math.abs(upper.start - lower.start) <= options.onsetWindow &&
          upper.velocity <= options.overtoneLoudness * lower.velocity &&
          overlap(upper, lower) >= options.overtoneCover * (upper.end - upper.start),
      ),
  );
}

/**
 * The highest note at each moment, as a line of notes that never overlap. In onset order (highest
 * first among equal onsets), a note joins the line unless a higher line note is still sounding,
 * more than `onsetWindow` past the new onset; a note that joins cuts the one before it short. A
 * note held under a higher one does not come back when that ends. Cut notes shorter than
 * `minDuration` are dropped.
 */
export function skyline(
  notes: readonly NoteEvent[],
  options: Pick<MelodyOptions, 'minDuration' | 'onsetWindow'> = MELODY_DEFAULTS,
): NoteEvent[] {
  const line: NoteEvent[] = [];
  for (const note of notes.toSorted(byOnset)) {
    const last = line.at(-1);
    if (last && last.end > note.start + options.onsetWindow && last.pitch > note.pitch) continue;
    if (last && last.end > note.start) line[line.length - 1] = { ...last, end: note.start };
    line.push(note);
  }
  return line.filter((note) => note.end - note.start >= options.minDuration);
}

/** The melody line: overtones removed, short notes dropped, then the skyline. */
export function melodyLine(
  notes: readonly NoteEvent[],
  options: MelodyOptions = MELODY_DEFAULTS,
): NoteEvent[] {
  const kept = removeOvertones(notes, options).filter(
    (note) => note.end - note.start >= options.minDuration,
  );
  return skyline(kept, options);
}
