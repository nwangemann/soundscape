import { arrange } from '../src/testset/arrange.ts';
import { PIECES } from '../src/testset/pieces.ts';
import { expandPiece } from '../src/testset/score.ts';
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
