/**
 * "Hear it" on a teaching card: the card's example progression played with the chord backing's
 * voice, a chord per bar at a fixed tempo, through its own short-lived `AudioContext`. The timing
 * is pure and unit-tested; `playExample` does the Web Audio part.
 */
import { EXAMPLE_BEATS_PER_BAR, type ExampleChord } from '@/core/cards.ts';
import { chordVoicing } from '@/core/midi.ts';
import { playNote, RELEASE_SECONDS } from './voice.ts';

/** The examples' tempo: at 90 BPM a four-beat bar lasts 2.67 s. */
export const EXAMPLE_BPM = 90;
/** Room between creating the context and the first chord, so the attack is not clipped. */
const LEAD_SECONDS = 0.05;
const BASS_VELOCITY = 0.8;
const CHORD_VELOCITY = 0.7;

export interface ExampleNote {
  readonly pitch: number;
  readonly velocity: number;
  /** Seconds from the example's start. */
  readonly start: number;
  readonly seconds: number;
}

/** Seconds a chord of `beats` beats lasts at `bpm`. */
const beatSeconds = (beats: number, bpm: number) => (beats * 60) / bpm;

/** How long an example lasts, without the last note's release. */
export const exampleSeconds = (chords: readonly ExampleChord[], bpm = EXAMPLE_BPM) =>
  chords.reduce((total, chord) => total + beatSeconds(chord.beats, bpm), 0);

/** Every note of an example in playing order: each chord's voicing, bass first, held for its beats. */
export function exampleNotes(chords: readonly ExampleChord[], bpm = EXAMPLE_BPM): ExampleNote[] {
  let start = 0;
  return chords.flatMap(({ chord, beats }) => {
    const seconds = beatSeconds(beats, bpm);
    const notes = chordVoicing(chord).map((pitch, index) => ({
      pitch,
      velocity: index === 0 ? BASS_VELOCITY : CHORD_VELOCITY,
      start,
      seconds,
    }));
    start += seconds;
    return notes;
  });
}

/** A bar's length at the examples' tempo, for captions and tests. */
export const EXAMPLE_BAR_SECONDS = beatSeconds(EXAMPLE_BEATS_PER_BAR, EXAMPLE_BPM);

/**
 * Play an example now. Call it from a click, so the browser lets the context start. Returns a
 * function that stops it at once; `onEnd` runs when it ends by itself (not when stopped).
 */
export function playExample(chords: readonly ExampleChord[], onEnd: () => void): () => void {
  const context = new AudioContext();
  const begin = context.currentTime + LEAD_SECONDS;
  const envelopes = exampleNotes(chords).map(
    (note) =>
      playNote(context, context.destination, note, begin + note.start, note.seconds).envelope,
  );
  let stopped = false;
  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    for (const envelope of envelopes) envelope.disconnect();
    context.close().catch(() => undefined);
  }
  const timer = setTimeout(
    () => {
      stop();
      onEnd();
    },
    (LEAD_SECONDS + exampleSeconds(chords) + RELEASE_SECONDS) * 1000 + 50,
  );
  return stop;
}
