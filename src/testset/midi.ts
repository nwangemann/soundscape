import * as tonejsMidi from '@tonejs/midi';
import type { Arrangement, DrumKind } from './arrange.ts';

// See src/core/midi.ts: Node sees the CommonJS bundle only as `default`.
const { Midi } = (
  'Midi' in tonejsMidi ? tonejsMidi : (tonejsMidi as { default: typeof tonejsMidi }).default
) as typeof tonejsMidi;

/** General MIDI percussion keys for the synth's drums. */
const DRUM_KEYS: Readonly<Record<DrumKind, number>> = { kick: 36, snare: 38, hat: 42 };

/**
 * Write an arrangement as a Standard MIDI File at a steady `bpm`: pitched notes on channel 1 and
 * drums on channel 10 (General MIDI percussion), in `beatsPerBar`/4 time, or with `subdivision` 3
 * in the compound meter of as many dotted beats (12/8 for four), its tempo in quarter notes (no
 * time signature when `beatsPerBar` is not given). Everything moves
 * `offset` seconds earlier, so a piece that starts after a lead-in starts on the file's first beat
 * and bar, as MIDI files do.
 */
export function midiFromArrangement(
  arrangement: Arrangement,
  bpm: number,
  offset = 0,
  beatsPerBar?: number,
  subdivision: 2 | 3 = 2,
): Uint8Array<ArrayBuffer> {
  const midi = new Midi();
  // MIDI tempo counts quarter notes; a compound beat (12/8) is a dotted quarter.
  const compound = subdivision === 3;
  midi.header.setTempo(compound ? bpm * 1.5 : bpm);
  if (beatsPerBar !== undefined) {
    midi.header.timeSignatures.push({
      ticks: 0,
      timeSignature: compound ? [beatsPerBar * 3, 8] : [beatsPerBar, 4],
    });
    midi.header.update();
  }
  const track = midi.addTrack();
  track.channel = 0;
  for (const note of arrangement.notes) {
    track.addNote({
      midi: note.midi,
      time: Math.max(0, note.start - offset),
      duration: note.duration,
      velocity: note.velocity,
    });
  }
  if (arrangement.drums.length > 0) {
    const drums = midi.addTrack();
    drums.channel = 9;
    for (const hit of arrangement.drums) {
      drums.addNote({
        midi: DRUM_KEYS[hit.kind],
        time: Math.max(0, hit.time - offset),
        duration: 0.1,
        velocity: hit.velocity,
      });
    }
  }
  return Uint8Array.from(midi.toArray());
}
