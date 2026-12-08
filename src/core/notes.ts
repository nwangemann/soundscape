// Notes in time: the shape every symbolic input (MIDI, MusicXML) is read into, and the
// chromagram made from them, so chords, keys and sections run unchanged on it.
import type { Chromagram } from './chroma.ts';

/** A sounding note, in seconds. */
export interface NoteEvent {
  readonly start: number;
  readonly end: number;
  /** MIDI note number, 60 = middle C. */
  readonly pitch: number;
  /** 0–1. */
  readonly velocity: number;
}

/** What a score file says about the music: its pitched notes, its beats and its length. */
export interface Score {
  /** Pitched notes in time order; percussion is left out. */
  readonly notes: readonly NoteEvent[];
  /** Beat times in seconds, from the file's tempo map (and, for MusicXML, its time signatures). */
  readonly beats: readonly number[];
  /** Seconds to the end of the last note or track. */
  readonly duration: number;
  /** Bar starts in seconds, a subset of `beats`, when the file states its time signatures. */
  readonly downbeats?: readonly number[];
  /** Beats in the most common bar, when the file states its time signatures. */
  readonly beatsPerBar?: number;
  /**
   * The most common bar is in a compound meter (6/8, 9/8, 12/8): its beats are dotted and split
   * in three. Set when the file states its time signatures.
   */
  readonly compound?: boolean;
}

/** A time signature: beats in the bar and the note value (4 = quarter) of each. */
export interface TimeSignature {
  readonly beats: number;
  readonly beatType: number;
}

/** A bar's length in quarter notes under a time signature. */
export const measureQuarters = ({ beats, beatType }: TimeSignature) => (beats * 4) / beatType;

/**
 * The counted beat in quarter notes: the dotted beat in compound meters (6/8, 9/8, 12/8, 6/4…),
 * otherwise the signature's note value (a quarter in 4/4, a half in 2/2).
 */
export function beatQuarters({ beats, beatType }: TimeSignature): number {
  const unit = 4 / beatType;
  return beats > 3 && beats % 3 === 0 && beatType >= 4 ? unit * 3 : unit;
}

/** A compound meter (6/8, 9/8, 12/8…): the counted beat is dotted, three of the written notes. */
export function isCompound(signature: TimeSignature): boolean {
  return beatQuarters(signature) !== 4 / signature.beatType;
}

/** The most common value, the first one seen on a tie; `undefined` for none. */
export function mostCommon(values: readonly number[]): number | undefined {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: number | undefined;
  for (const [v, c] of counts) if (best === undefined || c > (counts.get(best) ?? 0)) best = v;
  return best;
}

/**
 * Seconds between frames, the audio chromagram's hop (1024 samples at 12 kHz), so key and chord
 * parameters tuned on audio carry over.
 */
export const NOTE_HOP = 1024 / 12000;

/**
 * Weights of the overtones each note adds, fundamental first: harmonic h at 1/h, up to the sixth
 * (octave, fifth, two octaves, major third, fifth). Recorded notes carry these, and key detection
 * was tuned on recordings: with the fundamental alone, D dorian read as G major and a pivot
 * modulation was missed (key exact 90.0% on the synthetic set, 97.1% with these; see ADR 0020).
 */
export const NOTE_HARMONICS: readonly number[] = [1, 1 / 2, 1 / 3, 1 / 4, 1 / 5, 1 / 6];

/**
 * A chromagram from notes: each frame adds, for every note sounding in it and each of its
 * `harmonics`, the harmonic's weight times the note's velocity times the share of the frame it
 * sounds, to the harmonic's pitch class (equal-tempered: the third harmonic is a fifth up). Notes
 * hold steady while they sound. Frame f covers [f·hop, (f + 1)·hop) and is centred half a hop in.
 */
export function noteChromagram(
  notes: readonly NoteEvent[],
  duration: number,
  hop = NOTE_HOP,
  harmonics: readonly number[] = NOTE_HARMONICS,
): Chromagram {
  const count = Math.max(1, Math.ceil(duration / hop));
  const frames = Array.from({ length: count }, () => new Float64Array(12));
  for (const note of notes) {
    const pc = ((note.pitch % 12) + 12) % 12;
    const first = Math.max(0, Math.floor(note.start / hop));
    const last = Math.min(count - 1, Math.ceil(note.end / hop) - 1);
    for (let f = first; f <= last; f++) {
      const overlap = Math.min(note.end, (f + 1) * hop) - Math.max(note.start, f * hop);
      const frame = frames[f];
      if (!frame || !(overlap > 0)) continue;
      harmonics.forEach((weight, h) => {
        const hpc = (pc + Math.round(12 * Math.log2(h + 1))) % 12;
        frame[hpc] = (frame[hpc] ?? 0) + (weight * note.velocity * overlap) / hop;
      });
    }
  }
  return { frames, hop, offset: hop / 2 };
}
