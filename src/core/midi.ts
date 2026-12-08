// MIDI input and output: a Standard MIDI File read into notes and beats (a `Score`, see
// notes.ts), and an analysis's chords written as block chords on its beats.
import * as tonejsMidi from '@tonejs/midi';
import type { ChordEstimate } from './analysis.ts';
import { chordPitchClasses } from './chord.ts';
import {
  beatQuarters,
  isCompound,
  measureQuarters,
  mostCommon,
  type NoteEvent,
  type Score,
} from './notes.ts';

// The package's main entry is a CommonJS bundle: Node's ESM loader offers it only as `default`,
// while Vite's pre-bundling gives the named export. Take whichever is there.
const { Midi } = (
  'Midi' in tonejsMidi ? tonejsMidi : (tonejsMidi as { default: typeof tonejsMidi }).default
) as typeof tonejsMidi;
type Midi = InstanceType<typeof Midi>;

/** MIDI channel 10 (index 9) is General MIDI percussion: drum sounds, not pitches. */
const PERCUSSION_CHANNEL = 9;

/**
 * Read a Standard MIDI File. Beats and bars follow its time signatures (see `beatsAndBars`); a
 * file without one gets quarter-note beats and no bars. Times follow the file's tempo map (ticks
 * per quarter note from its header), from the start to the end of the music. Throws a RangeError when the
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
  return { notes, duration, ...beatsAndBars(midi, duration) };
}

/**
 * Beats from the start to `duration`: quarter notes when the file has no time signature,
 * otherwise each signature's counted beat (see `beatQuarters`) with a bar starting at the
 * signature and every bar length after it. `beatsPerBar` is the most common count of beats in a
 * bar, and `compound` says whether the most common bar is in a compound meter.
 */
function beatsAndBars(
  midi: Midi,
  duration: number,
): Pick<Score, 'beats' | 'downbeats' | 'beatsPerBar' | 'compound'> {
  const { ppq } = midi.header;
  const seconds = (ticks: number) => midi.header.ticksToSeconds(ticks);
  const beats: number[] = [];
  if (!(ppq > 0)) return { beats };
  const signatures = midi.header.timeSignatures
    .map((t) => ({
      ticks: t.ticks,
      beats: t.timeSignature[0] ?? 4,
      beatType: t.timeSignature[1] ?? 4,
    }))
    .filter((t) => t.beats > 0 && t.beatType > 0)
    .toSorted((a, b) => a.ticks - b.ticks);
  if (signatures.length === 0) {
    for (let ticks = 0; seconds(ticks) <= duration + 1e-6; ticks += ppq) beats.push(seconds(ticks));
    return { beats };
  }

  // Before the first signature, quarter notes without bars.
  for (let ticks = 0; ticks < (signatures[0]?.ticks ?? 0); ticks += ppq) beats.push(seconds(ticks));
  const downbeats: number[] = [];
  const perBar: number[] = [];
  const compoundBars: number[] = [];
  signatures.forEach((signature, i) => {
    const next = signatures[i + 1]?.ticks ?? Infinity;
    const step = beatQuarters(signature) * ppq;
    const bar = measureQuarters(signature) * ppq;
    const count = Math.round(bar / step);
    for (
      let start = signature.ticks;
      start < next && seconds(start) <= duration + 1e-6;
      start += bar
    ) {
      downbeats.push(seconds(start));
      perBar.push(count);
      compoundBars.push(isCompound(signature) ? 1 : 0);
      for (let k = 0; k < count && start + k * step < next; k++) {
        const time = seconds(start + k * step);
        if (time > duration + 1e-6) break;
        beats.push(time);
      }
    }
  });
  const beatsPerBar = mostCommon(perBar);
  const compound = mostCommon(compoundBars);
  return {
    beats,
    downbeats,
    ...(beatsPerBar !== undefined && { beatsPerBar }),
    ...(compound !== undefined && { compound: compound === 1 }),
  };
}

/** Lowest root of the upper voicing (G3), so chords sit G3–F5 in root position. */
const CHORD_FLOOR = 55;
/** Bass notes sit C2–B2. */
const BASS_FLOOR = 36;
const CHORD_VELOCITY = 0.7;
const BASS_VELOCITY = 0.8;

/** A chord in root position from G3 up, with its root doubled in the bass. */
export function chordVoicing(chord: NonNullable<ChordEstimate['chord']>): number[] {
  const root = CHORD_FLOOR + ((((chord.root - CHORD_FLOOR) % 12) + 12) % 12);
  const upper = chordPitchClasses(chord)
    .map((pc) => root + ((((pc - chord.root) % 12) + 12) % 12))
    .toSorted((a, b) => a - b);
  return [BASS_FLOOR + (((chord.root % 12) + 12) % 12), ...upper];
}

/**
 * Chords as notes: each chord struck as a block (bass plus root-position triad or seventh) on every
 * beat it holds, each strike lasting to the next beat or the chord's end, or held whole when no
 * beat falls on it. A chord that starts between beats is struck at its start too. "No chord" is
 * silence. Notes are in time order, bass first within a strike. The MIDI export and the practice
 * backing both play these.
 */
export function chordStrikes(
  chords: readonly ChordEstimate[],
  beats: readonly number[] = [],
): NoteEvent[] {
  const notes: NoteEvent[] = [];
  for (const c of chords) {
    if (!c.chord || !(c.end > c.start)) continue;
    const inside = beats.filter((b) => b >= c.start - 1e-6 && b < c.end - 1e-6);
    const strikes =
      inside.length > 0 && Math.abs((inside[0] ?? 0) - c.start) < 1e-6
        ? inside
        : [c.start, ...inside];
    const voicing = chordVoicing(c.chord);
    strikes.forEach((start, i) => {
      const end = strikes[i + 1] ?? c.end;
      voicing.forEach((pitch, v) =>
        notes.push({ start, end, pitch, velocity: v === 0 ? BASS_VELOCITY : CHORD_VELOCITY }),
      );
    });
  }
  return notes;
}

/**
 * Write chords as a Standard MIDI File: the notes of `chordStrikes`. Times stay in seconds: the
 * file's tempo is `tempo` (120 BPM when unknown) and notes sit at the analysed times, so they line
 * up with the recording even where the beat drifts. No key or time signature is written.
 */
export function chordsToMidi(
  chords: readonly ChordEstimate[],
  beats: readonly number[] = [],
  tempo = 120,
  name = 'Chords',
): Uint8Array<ArrayBuffer> {
  const midi = new Midi();
  midi.header.setTempo(tempo > 0 ? tempo : 120);
  midi.header.name = name;
  const track = midi.addTrack();
  track.name = name;
  track.channel = 0;
  for (const note of chordStrikes(chords, beats)) {
    track.addNote({
      midi: note.pitch,
      time: note.start,
      duration: note.end - note.start,
      velocity: note.velocity,
    });
  }
  return Uint8Array.from(midi.toArray());
}
