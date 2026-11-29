// Render the synthetic test set: one WAV and one ground-truth JSON per piece, plus index.json.
// Usage: npm run testset [-- <output folder>]   (default: testset/, which git ignores)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { arrange } from '../src/testset/arrange.ts';
import { PIECES } from '../src/testset/pieces.ts';
import { expandPiece } from '../src/testset/score.ts';
import { DEFAULT_SAMPLE_RATE, render } from '../src/testset/synth.ts';
import { encodeWav } from '../src/testset/wav.ts';

const outDir = process.argv[2] ?? 'testset';
mkdirSync(outDir, { recursive: true });

const started = performance.now();
const index = [];
for (const piece of PIECES) {
  const truth = expandPiece(piece);
  const samples = render(arrange(piece, truth), truth.duration, DEFAULT_SAMPLE_RATE);
  writeFileSync(join(outDir, `${piece.id}.wav`), encodeWav(samples, DEFAULT_SAMPLE_RATE));
  writeFileSync(join(outDir, `${piece.id}.json`), `${JSON.stringify(truth, null, 2)}\n`);
  index.push({ id: piece.id, audio: `${piece.id}.wav`, truth: `${piece.id}.json` });
  console.log(`${piece.id}  ${truth.duration.toFixed(1)} s  ${truth.chords.length} chords`);
}
writeFileSync(
  join(outDir, 'index.json'),
  `${JSON.stringify({ sampleRate: DEFAULT_SAMPLE_RATE, pieces: index }, null, 2)}\n`,
);
const seconds = ((performance.now() - started) / 1000).toFixed(1);
console.log(`Rendered ${PIECES.length} pieces to ${outDir}/ in ${seconds} s`);
