// Score the melody (ADR 0023) in a real browser: TF.js's CPU backend in Node runs at about 22×
// real time, so the built melody worker runs in Chromium on the GPU instead. Each clip is decoded
// and resampled in the page the way the app does it, and the notes come back here for scoring:
// note F and top-line accuracy of the raw notes, and of the melody line from `src/core/melody.ts`.
// Usage: npm run build && npm run eval:melody [-- --set synthetic|guitarset|all] [--limit n]
//          [--cache notes.json] [--json results.json]
// With --cache, detected notes are read from the file if it exists, else written to it, so the
// melody line can be re-scored without running the model again.
import { chromium } from '@playwright/test';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { preview } from 'vite';
import { melodyLine, skyline } from '../src/core/melody.ts';
import type { NoteEvent } from '../src/core/notes.ts';
import type { Jams } from '../src/eval/guitarset.ts';
import {
  guitarSetNotes,
  NOTE_ONSET_WINDOW,
  poolNoteScores,
  poolTopLine,
  scoreNotes,
  scoreTopLine,
  syntheticNotes,
  type NoteScore,
  type TopLineScore,
} from '../src/eval/melody.ts';
import { PIECES } from '../src/testset/pieces.ts';

const { values } = parseArgs({
  options: {
    set: { type: 'string', default: 'all' },
    limit: { type: 'string' },
    cache: { type: 'string' },
    json: { type: 'string' },
  },
});
// The callback passed to page.evaluate runs in the browser; the scripts compile without the DOM
// lib, so declare the few browser classes it uses.
interface BrowserAudioBuffer {
  readonly length: number;
  readonly sampleRate: number;
  readonly duration: number;
  getChannelData(channel: number): Float32Array;
}
declare const OfflineAudioContext: new (
  channels: number,
  length: number,
  sampleRate: number,
) => {
  readonly destination: unknown;
  decodeAudioData(bytes: ArrayBuffer): Promise<BrowserAudioBuffer>;
  createBufferSource(): {
    buffer: BrowserAudioBuffer | null;
    connect(destination: unknown): void;
    start(): void;
  };
  startRendering(): Promise<BrowserAudioBuffer>;
};
interface WorkerReply {
  readonly type: string;
  readonly notes?: NoteEvent[];
  readonly message?: string;
}
interface BrowserWorker {
  addEventListener(type: 'message', listener: (event: { data: WorkerReply }) => void): void;
  removeEventListener(type: 'message', listener: (event: { data: WorkerReply }) => void): void;
  postMessage(message: unknown, transfer: ArrayBuffer[]): void;
}
declare const Worker: new (url: string, options: { type: 'module' }) => BrowserWorker;

const PORT = 4177;
const GPU_FLAGS = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];
const GUITARSET = 'realset/guitarset';

interface Clip {
  readonly id: string;
  readonly set: 'synthetic' | 'guitarset-solo';
  readonly audio: string;
  readonly reference: () => NoteEvent[];
}

function clips(): Clip[] {
  const limit = values.limit ? Number(values.limit) : Infinity;
  const list: Clip[] = [];
  if (values.set === 'synthetic' || values.set === 'all') {
    if (!existsSync('testset/index.json')) {
      console.error('No synthetic test set. Run "npm run testset" first.');
      process.exit(1);
    }
    for (const piece of PIECES.slice(0, limit))
      list.push({
        id: piece.id,
        set: 'synthetic',
        audio: join('testset', `${piece.id}.wav`),
        reference: () => syntheticNotes(piece),
      });
  }
  if (values.set === 'guitarset' || values.set === 'all') {
    const annotations = join(GUITARSET, 'annotation');
    if (!existsSync(annotations)) {
      console.error(`No GuitarSet at ${GUITARSET}/ (see docs/data-sources.md); skipping it.`);
    } else {
      const solos = readdirSync(annotations)
        .filter((name) => name.endsWith('_solo.jams'))
        .toSorted()
        .slice(0, limit);
      for (const name of solos) {
        const id = name.replace(/\.jams$/, '');
        list.push({
          id,
          set: 'guitarset-solo',
          audio: join(GUITARSET, 'audio', `${id}_mic.wav`),
          reference: () =>
            guitarSetNotes(JSON.parse(readFileSync(join(annotations, name), 'utf8')) as Jams),
        });
      }
    }
  }
  return list;
}

interface Detected {
  readonly notes: NoteEvent[];
  readonly seconds: number;
  readonly duration: number;
}

/** Run every clip through the built melody worker in Chromium, adding each result to `results`. */
async function detect(
  list: readonly Clip[],
  results: Record<string, Detected>,
  onClip: () => void,
): Promise<void> {
  const assets = readdirSync('dist/assets');
  const worker = assets.find((name) => /^melody\.worker-[\w-]+\.js$/.test(name));
  if (!worker) {
    console.error('No built melody worker in dist/assets. Run "npm run build" first.');
    process.exit(1);
  }
  const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'silent' });
  const browser = await chromium.launch({ args: GPU_FLAGS });
  try {
    const page = await browser.newPage();
    const byPath = new Map(list.map((clip) => [`/eval-audio/${clip.id}.wav`, clip.audio]));
    // The clips are served from disk by Playwright, so names with "#" need no renaming.
    await page.route('**/eval-audio/**', (route) => {
      const file = byPath.get(decodeURIComponent(new URL(route.request().url()).pathname));
      return file
        ? route.fulfill({ body: readFileSync(file), contentType: 'audio/wav' })
        : route.fulfill({ status: 404 });
    });
    await page.goto(`http://localhost:${PORT}/`);
    for (const [n, clip] of list.entries()) {
      const result = await page.evaluate(
        async ({ url, workerUrl, rate }) => {
          // Decode and resample as src/worker/client.ts and resampleForMelody do.
          const bytes = await (await fetch(url)).arrayBuffer();
          const decoded = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes);
          const frames = Math.max(1, Math.ceil((decoded.length * rate) / decoded.sampleRate));
          const context = new OfflineAudioContext(1, frames, rate);
          const source = context.createBufferSource();
          source.buffer = decoded;
          source.connect(context.destination);
          source.start();
          const samples = (await context.startRendering()).getChannelData(0);
          const scope = globalThis as unknown as { melodyWorker?: BrowserWorker };
          const melodyWorker = (scope.melodyWorker ??= new Worker(workerUrl, { type: 'module' }));
          const started = performance.now();
          const message = await new Promise<WorkerReply>((resolve) => {
            melodyWorker.addEventListener('message', function listen(event) {
              if (event.data.type === 'progress') return;
              melodyWorker.removeEventListener('message', listen);
              resolve(event.data);
            });
            melodyWorker.postMessage({ type: 'melody', id: 0, samples }, [
              samples.buffer as ArrayBuffer,
            ]);
          });
          return {
            ...message,
            seconds: (performance.now() - started) / 1000,
            duration: decoded.duration,
          };
        },
        {
          url: `/eval-audio/${encodeURIComponent(clip.id)}.wav`,
          workerUrl: `/assets/${worker}`,
          rate: 22050,
        },
      );
      if (result.type !== 'notes' || !result.notes)
        throw new Error(`${clip.id}: ${result.type} ${result.message ?? ''}`);
      results[clip.id] = {
        notes: result.notes,
        seconds: result.seconds,
        duration: result.duration,
      };
      onClip();
      process.stderr.write(`\r${n + 1}/${list.length} ${clip.id}`.padEnd(60));
    }
    process.stderr.write('\n');
  } finally {
    await browser.close();
    await server.close();
  }
}

interface ClipScore {
  readonly id: string;
  readonly set: Clip['set'];
  readonly rawNotes: NoteScore;
  readonly rawTop: TopLineScore;
  readonly lineNotes: NoteScore;
  readonly lineTop: TopLineScore;
  readonly seconds: number;
  readonly duration: number;
}

const list = clips();
const cached: Record<string, Detected> =
  values.cache && existsSync(values.cache)
    ? (JSON.parse(readFileSync(values.cache, 'utf8')) as Record<string, Detected>)
    : {};
const missing = list.filter((clip) => !(clip.id in cached));
const detected: Record<string, Detected> = { ...cached };
// The cache is saved after every clip, so a failure keeps what was done.
if (missing.length)
  await detect(missing, detected, () => {
    if (values.cache) writeFileSync(values.cache, JSON.stringify(detected));
  });

const scores: ClipScore[] = list.map((clip) => {
  const reference = clip.reference();
  const { notes, seconds, duration } = detected[clip.id]!;
  // The reference melody is its own top line, cut the same way but keeping every note.
  const referenceLine = skyline(reference, { minDuration: 0, onsetWindow: NOTE_ONSET_WINDOW });
  const line = melodyLine(notes);
  return {
    id: clip.id,
    set: clip.set,
    rawNotes: scoreNotes(reference, notes),
    rawTop: scoreTopLine(reference, notes),
    lineNotes: scoreNotes(referenceLine, line),
    lineTop: scoreTopLine(reference, line),
    seconds,
    duration,
  };
});

const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
const row = (name: string, s: Omit<ClipScore, 'id' | 'set'>) =>
  [
    name.padEnd(32),
    `note F ${pct(s.rawNotes.f)} (P ${pct(s.rawNotes.precision)} R ${pct(s.rawNotes.recall)})`,
    `top ${pct(s.rawTop.accuracy)}`,
    `| line F ${pct(s.lineNotes.f)} (P ${pct(s.lineNotes.precision)} R ${pct(s.lineNotes.recall)})`,
    `top ${pct(s.lineTop.accuracy)}`,
  ].join('  ');

for (const s of scores) console.log(row(s.id, s));
console.log();
for (const set of ['synthetic', 'guitarset-solo'] as const) {
  const group = scores.filter((s) => s.set === set);
  if (!group.length) continue;
  const seconds = group.reduce((t, s) => t + s.seconds, 0);
  const duration = group.reduce((t, s) => t + s.duration, 0);
  console.log(
    row(`${set} (${group.length})`, {
      rawNotes: poolNoteScores(group.map((s) => s.rawNotes)),
      rawTop: poolTopLine(group.map((s) => s.rawTop)),
      lineNotes: poolNoteScores(group.map((s) => s.lineNotes)),
      lineTop: poolTopLine(group.map((s) => s.lineTop)),
      seconds,
      duration,
    }),
    ` detection ${pct(seconds / duration)} of audio length`,
  );
}
if (values.json) writeFileSync(values.json, JSON.stringify(scores, null, 2));
