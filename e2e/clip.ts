import { arrange } from '../src/testset/arrange.ts';
import { PIECES } from '../src/testset/pieces.ts';
import { midiFromArrangement } from '../src/testset/midi.ts';
import { musicXmlFromArrangement } from '../src/testset/musicxml.ts';
import { expandPiece, LEAD_IN_SECONDS } from '../src/testset/score.ts';
import { DEFAULT_SAMPLE_RATE, render } from '../src/testset/synth.ts';
import { encodeWav } from '../src/testset/wav.ts';

/**
 * Render a synthetic test-set piece to WAV with the project's own synth, so its key and tempo
 * are known exactly and no audio file needs to be committed.
 */
export function renderClip(id: string) {
  const piece = PIECES.find((p) => p.id === id);
  if (!piece) throw new Error(`No test piece ${id}`);
  const truth = expandPiece(piece);
  const samples = render(arrange(piece, truth), truth.duration, DEFAULT_SAMPLE_RATE);
  return { piece, wav: Buffer.from(encodeWav(samples, DEFAULT_SAMPLE_RATE)) };
}

/** The same piece as a MIDI file, starting on its first beat (no lead-in). */
export function renderMidiClip(id: string) {
  const piece = PIECES.find((p) => p.id === id);
  if (!piece) throw new Error(`No test piece ${id}`);
  const truth = expandPiece(piece);
  const midi = midiFromArrangement(arrange(piece, truth), piece.bpm, LEAD_IN_SECONDS);
  return { piece, midi: Buffer.from(midi) };
}

/**
 * The same piece as an uncompressed MusicXML score, starting on its first beat; with `repeats`,
 * passages that come straight back are written once between repeat barlines.
 */
export function renderMusicXmlClip(id: string, repeats = false) {
  const piece = PIECES.find((p) => p.id === id);
  if (!piece) throw new Error(`No test piece ${id}`);
  const truth = expandPiece(piece);
  const xml = musicXmlFromArrangement(
    arrange(piece, truth),
    piece.bpm,
    piece.beatsPerBar,
    LEAD_IN_SECONDS,
    { repeats },
  );
  return { piece, xml: Buffer.from(xml) };
}
