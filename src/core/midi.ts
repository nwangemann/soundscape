// MIDI input: a Standard MIDI File read into notes and beats, and the notes turned into the same
// chromagram the audio path measures, so chords, keys and sections run unchanged.
import * as tonejsMidi from '@tonejs/midi';
import type { Chromagram } from './chroma.ts';

// The package's main entry is a CommonJS bundle: Node's ESM loader offers it only as `default`,
// while Vite's pre-bundling gives the named export. Take whichever is there.
const { Midi } = (
  'Midi' in tonejsMidi ? tonejsMidi : (tonejsMidi as { default: typeof tonejsMidi }).default
) as typeof tonejsMidi;
type Midi = InstanceType<typeof Midi>;

/** A sounding note, in seconds. */
export interface NoteEvent {
  readonly start: number;
  readonly end: number;
  /** MIDI note number, 60 = middle C. */
  readonly pitch: number;
  /** 0–1. */
  readonly velocity: number;
}

/** What a MIDI file says about the music: its pitched notes, its beats and its length. */
export interface Score {
  /** Pitched notes in time order; percussion (channel 10) is left out. */
  readonly notes: readonly NoteEvent[];
  /** Quarter-note beat times in seconds, from the file's tempo map. */
  readonly beats: readonly number[];
  /** Seconds to the end of the last note or track. */
  readonly duration: number;
}

/** MIDI channel 10 (index 9) is General MIDI percussion: drum sounds, not pitches. */
const PERCUSSION_CHANNEL = 9;

/**
 * Read a Standard MIDI File. Beats are quarter notes at the file's tempo map (ticks per quarter
 * note from its header), from the start to the end of the music. Throws a RangeError when the
 * bytes are not a MIDI file or it holds no pitched notes.
 */
export function readMidi(bytes: ArrayBuffer | Uint8Array): Score {
  let midi: Midi;
  try {
    midi = new Midi(bytes);
  } catch (error) {
    throw new RangeError(
      `Not a readable MIDI file: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const notes = midi.tracks
    .filter((track) => track.channel !== PERCUSSION_CHANNEL)
    .flatMap((track) =>
      track.notes.map((n) => ({
        start: n.time,
        end: n.time + n.duration,
        pitch: n.midi,
        velocity: n.velocity,
      })),
    )
    .filter((n) => n.end > n.start)
    .toSorted((a, b) => a.start - b.start || a.pitch - b.pitch);
  if (notes.length === 0) throw new RangeError('The MIDI file has no pitched notes.');

  const duration = Math.max(midi.duration, ...notes.map((n) => n.end));
  const ppq = midi.header.ppq;
  const beats: number[] = [];
  for (let ticks = 0; ; ticks += ppq) {
    const time = midi.header.ticksToSeconds(ticks);
    if (time > duration + 1e-6 || !(ppq > 0)) break;
    beats.push(time);
  }
  return { notes, beats, duration };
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
