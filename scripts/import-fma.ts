// Build the Free Music Archive evaluation set from the committed track list and hand labels.
// Usage: npm run import:fma [-- --download] [--set realset/fma]
//   --download  fetch any missing MP3 from FMA (the tracks in labels/fma/tracks.json, ~37 MB)
// Each MP3 is converted to WAV with macOS afconvert or ffmpeg, whichever is installed. Tracks
// whose label file in labels/fma/ is still empty are skipped. See docs/data-sources.md.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { fmaTruth, isLabelled, type FmaLabels, type FmaTrack } from '../src/eval/fma.ts';
import { decodeWav } from '../src/testset/wav.ts';

const LABELS = 'labels/fma';
const { values } = parseArgs({
  options: {
    download: { type: 'boolean', default: false },
    set: { type: 'string', default: 'realset/fma' },
  },
});
const setDir = values.set;
const { tracks } = JSON.parse(readFileSync(join(LABELS, 'tracks.json'), 'utf8')) as {
  tracks: FmaTrack[];
};
for (const dir of ['download', 'audio', 'truth']) mkdirSync(join(setDir, dir), { recursive: true });

function has(command: string): boolean {
  try {
    execFileSync('which', [command], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function toWav(mp3: string, wav: string) {
  if (has('afconvert')) execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16', mp3, wav]);
  else if (has('ffmpeg'))
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', mp3, '-c:a', 'pcm_s16le', wav]);
  else throw new Error('Converting MP3 needs afconvert (macOS) or ffmpeg on PATH.');
}

const index = [];
for (const track of tracks) {
  const mp3 = join(setDir, 'download', `${track.id}.mp3`);
  if (!existsSync(mp3)) {
    if (!values.download) {
      console.warn(`Skipping ${track.id}: no ${mp3} (run with --download)`);
      continue;
    }
    const response = await fetch(track.file);
    if (!response.ok) throw new Error(`${track.file}: HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length !== track.bytes)
      console.warn(`${track.id}: ${bytes.length} bytes, expected ${track.bytes}`);
    writeFileSync(mp3, bytes);
    console.log(`Downloaded ${track.id} (${(bytes.length / 1e6).toFixed(1)} MB)`);
  }
  const audio = join('audio', `${track.id}.wav`);
  if (!existsSync(join(setDir, audio))) toWav(mp3, join(setDir, audio));

  const labels = JSON.parse(readFileSync(join(LABELS, `${track.id}.json`), 'utf8')) as FmaLabels;
  if (!isLabelled(labels)) {
    console.warn(`Skipping ${track.id}: ${LABELS}/${track.id}.json has no key and chords yet`);
    continue;
  }
  const { sampleRate, channels } = decodeWav(readFileSync(join(setDir, audio)));
  const duration = (channels[0]?.length ?? 0) / sampleRate;
  const truthPath = join('truth', `${track.id}.json`);
  const truth = fmaTruth(track, labels, duration);
  writeFileSync(join(setDir, truthPath), `${JSON.stringify(truth, null, 2)}\n`);
  index.push({ id: track.id, audio, truth: truthPath });
}
writeFileSync(join(setDir, 'index.json'), `${JSON.stringify({ pieces: index }, null, 2)}\n`);
console.log(`Wrote ground truth for ${index.length} of ${tracks.length} FMA tracks to ${setDir}/`);
