// MIDI input: a Standard MIDI File read into notes and beats (a `Score`, see notes.ts).
import * as tonejsMidi from '@tonejs/midi';
import type { Score } from './notes.ts';

// The package's main entry is a CommonJS bundle: Node's ESM loader offers it only as `default`,
// while Vite's pre-bundling gives the named export. Take whichever is there.
const { Midi } = (
  'Midi' in tonejsMidi ? tonejsMidi : (tonejsMidi as { default: typeof tonejsMidi }).default
) as typeof tonejsMidi;
type Midi = InstanceType<typeof Midi>;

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
