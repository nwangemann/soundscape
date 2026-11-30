// Convert GuitarSet's accompaniment ("comp") annotations into ground truth the evaluation reads.
// Usage: npm run import:guitarset [-- <set folder>]   (default: realset/guitarset, which git ignores)
// The folder must hold GuitarSet's annotation/ and audio/ (mono mic) folders, unzipped from
// https://doi.org/10.5281/zenodo.3371780; see docs/data-sources.md.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { guitarSetTruth, type Jams } from '../src/eval/guitarset.ts';

const setDir = process.argv[2] ?? 'realset/guitarset';
const annotationDir = join(setDir, 'annotation');
if (!existsSync(annotationDir)) {
  console.error(`No GuitarSet annotations at ${annotationDir}/. See docs/data-sources.md.`);
  process.exit(1);
}
mkdirSync(join(setDir, 'truth'), { recursive: true });

const index = [];
for (const file of readdirSync(annotationDir).toSorted()) {
  if (!file.endsWith('_comp.jams')) continue;
  const truth = guitarSetTruth(JSON.parse(readFileSync(join(annotationDir, file), 'utf8')) as Jams);
  const audio = join('audio', `${truth.id}_mic.wav`);
  if (!existsSync(join(setDir, audio))) {
    console.warn(`Skipping ${truth.id}: no ${audio}`);
    continue;
  }
  const truthPath = join('truth', `${truth.id}.json`);
  writeFileSync(join(setDir, truthPath), `${JSON.stringify(truth, null, 2)}\n`);
  index.push({ id: truth.id, audio, truth: truthPath });
}
writeFileSync(join(setDir, 'index.json'), `${JSON.stringify({ pieces: index }, null, 2)}\n`);
console.log(`Wrote ground truth for ${index.length} GuitarSet comp recordings to ${setDir}/`);
