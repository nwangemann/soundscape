// Score the loop analysis (`analyzeLoop`) on loops cut from a real set: 2, 3, 4 and 8 bars cut at the
// labelled bar lines, clean and degraded to stand in for a phone microphone, against the file
// analysis (`analyze`) on the same clips. On the synthetic set, the pop and modal pieces are also cut
// as loops are written (whole cycles of their pattern, from its first chord), and key scores are
// split by whether the reference tonic chord sounds in the loop.
// Usage: npm run eval:loops [-- --set realset/guitarset] [--limit n] [--per-piece n] [--json file]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { analyze, type Analysis, type Audio } from '../src/core/analysis.ts';
import { downsample } from '../src/core/dsp.ts';
import { analyzeLoop, type LoopAnalysis } from '../src/core/loop.ts';
import { degrade, DEGRADATIONS, seededRandom } from '../src/eval/degrade.ts';
import { cutLoop, loopStarts, tonicHeard, writtenLoops, type LoopClip } from '../src/eval/loops.ts';
import { scorePiece, summarize, TEMPO_TOLERANCE, type PieceScore } from '../src/eval/metrics.ts';
import { PIECES } from '../src/testset/pieces.ts';
import type { GroundTruth } from '../src/testset/score.ts';
import { decodeWav } from '../src/testset/wav.ts';

const { values } = parseArgs({
  options: {
    set: { type: 'string', default: 'realset/guitarset' },
    limit: { type: 'string' },
    'per-piece': { type: 'string', default: '2' },
    json: { type: 'string' },
  },
});
const indexPath = join(values.set, 'index.json');
if (!existsSync(indexPath)) {
  console.error(`No set at ${values.set}/ (see docs/data-sources.md).`);
  process.exit(1);
}
const index = JSON.parse(readFileSync(indexPath, 'utf8')) as {
  pieces: { id: string; audio: string; truth: string }[];
};
const pieces = index.pieces.slice(0, values.limit === undefined ? undefined : Number(values.limit));
const perPiece = Number(values['per-piece']);

const BAR_LENGTHS = [2, 3, 4, 8] as const;
/** Largest error of each tap, in seconds, in the "taps" condition. */
const TAP_JITTER = 0.05;
const CONDITIONS = ['clean', 'phone', 'noisy', 'phone, loose taps'] as const;
type Condition = (typeof CONDITIONS)[number];

function loadMono(path: string): Audio {
  const { sampleRate, channels } = decodeWav(readFileSync(path));
  const length = channels[0]?.length ?? 0;
  const samples = new Float32Array(length);
  for (const channel of channels)
    for (let i = 0; i < length; i++)
      samples[i] = (samples[i] ?? 0) + (channel[i] ?? 0) / channels.length;
  // The analysis works at this rate anyway; doing it once per piece keeps the run short.
  return downsample({ samples, sampleRate });
}

interface Row {
  readonly bars: number;
  /** Cycles of the pattern for a loop as written; absent for a loop cut at evenly spread bars. */
  readonly cycles?: number;
  /** The reference tonic chord sounds in the loop (`tonicHeard`). */
  readonly tonic: boolean;
  readonly condition: Condition;
  readonly style: string;
  readonly beatAudible: boolean;
  readonly loop: PieceScore;
  readonly file: PieceScore;
  /** The right tempo is the loop analysis's first reading, or one of its first two. */
  readonly tempoFirst: boolean;
  readonly tempoTopTwo: boolean;
  readonly seconds: number;
  readonly analysisSeconds: number;
}

const tempoRight = (truth: GroundTruth, bpm: number | undefined) =>
  bpm !== undefined && Math.abs(bpm - truth.bpm) / truth.bpm <= TEMPO_TOLERANCE;

const rows: Row[] = [];
const random = seededRandom(7);

function score(clip: LoopClip, bars: number, condition: Condition, cycles?: number): Row {
  const started = performance.now();
  const loop: LoopAnalysis = analyzeLoop(clip.audio);
  const analysisSeconds = (performance.now() - started) / 1000;
  const file: Analysis = analyze(clip.audio);
  return {
    bars,
    ...(cycles !== undefined && { cycles }),
    tonic: tonicHeard(clip.truth),
    condition,
    style: clip.truth.style,
    beatAudible: clip.truth.beatAudible,
    loop: scorePiece(clip.truth, loop),
    file: scorePiece(clip.truth, file),
    tempoFirst: tempoRight(clip.truth, loop.tempoCandidates[0]?.bpm),
    tempoTopTwo: loop.tempoCandidates.slice(0, 2).some((c) => tempoRight(clip.truth, c.bpm)),
    seconds: clip.audio.samples.length / clip.audio.sampleRate,
    analysisSeconds,
  };
}

/** Pieces of the synthetic set built on a repeating pattern, by id. */
const LOOPED = new Map(
  PIECES.filter((piece) => piece.style === 'pop' || piece.style === 'modal').map((piece) => [
    piece.id,
    piece,
  ]),
);

for (const [p, entry] of pieces.entries()) {
  const truth = JSON.parse(readFileSync(join(values.set, entry.truth), 'utf8')) as GroundTruth;
  const clean = loadMono(join(values.set, entry.audio));
  const phone = degrade(clean, DEGRADATIONS.phone, p + 1);
  const versions: Record<Condition, Audio> = {
    clean,
    phone,
    noisy: degrade(clean, DEGRADATIONS.noisy, p + 1),
    'phone, loose taps': phone,
  };
  const cut = (condition: Condition, start: number, bars: number) => {
    const jitter = condition === 'phone, loose taps' ? TAP_JITTER : 0;
    return cutLoop(versions[condition], truth, start, bars, {
      startShift: jitter * (2 * random() - 1),
      endShift: jitter * (2 * random() - 1),
    });
  };
  for (const bars of BAR_LENGTHS) {
    for (const start of loopStarts(truth, bars, perPiece)) {
      for (const condition of CONDITIONS) {
        const clip = cut(condition, start, bars);
        if (clip) rows.push(score(clip, bars, condition));
      }
    }
  }
  const piece = LOOPED.get(truth.id);
  for (const written of piece ? writtenLoops(piece) : []) {
    for (const condition of CONDITIONS) {
      const clip = cut(condition, written.start, written.bars);
      if (clip) rows.push(score(clip, written.bars, condition, written.cycles));
    }
  }
  process.stderr.write(`\r${p + 1}/${pieces.length} pieces`);
}
process.stderr.write('\n');

const percent = (x: number | undefined) =>
  x === undefined ? '—'.padStart(7) : `${(100 * x).toFixed(1)}%`.padStart(7);
const share = (list: readonly Row[], test: (row: Row) => boolean) =>
  list.length === 0 ? undefined : list.filter(test).length / list.length;

/** Tempo is only counted where the beat can be heard, as in `scorePiece`. */
const heard = (list: readonly Row[]) => list.filter((r) => r.beatAudible);

function line(label: string, list: readonly Row[]) {
  const loop = summarize(list.map((r) => r.loop));
  const file = summarize(list.map((r) => r.file));
  return [
    label.padEnd(28),
    String(list.length).padStart(5),
    percent(loop.chords?.majMin),
    percent(file.chords?.majMin),
    percent(loop.key?.exact),
    percent(loop.key?.close),
    percent(file.key?.close),
    percent(loop.numerals?.accuracy),
    percent(share(heard(list), (r) => r.tempoFirst)),
    percent(share(heard(list), (r) => r.tempoTopTwo)),
    percent(file.tempo?.correct),
    percent(loop.downbeats?.fMeasure),
    percent(file.downbeats?.fMeasure),
  ].join(' ');
}

const header = [
  'loops'.padEnd(28),
  'n'.padStart(5),
  ...[
    'chords',
    '(file)',
    'key',
    'close',
    '(file)',
    'roman',
    'tempo1',
    'tempo2',
    '(file)',
    'bars',
    '(file)',
  ].map((h) => h.padStart(7)),
].join(' ');
console.log(
  `Loop analysis on ${values.set}/: ${pieces.length} pieces, up to ${perPiece} loops per piece and length\n`,
);
console.log(header);
console.log('-'.repeat(header.length));
const report: Record<string, unknown> = {};
const cutRows = rows.filter((r) => r.cycles === undefined);
const writtenRows = rows.filter((r) => r.cycles !== undefined);
for (const condition of CONDITIONS) {
  for (const bars of BAR_LENGTHS) {
    const list = cutRows.filter((r) => r.condition === condition && r.bars === bars);
    console.log(line(`${condition}, ${bars} bars`, list));
  }
  const list = cutRows.filter((r) => r.condition === condition);
  console.log(line(`${condition}, all`, list));
  console.log('');
  report[condition] = {
    loop: summarize(list.map((r) => r.loop)),
    file: summarize(list.map((r) => r.file)),
    tempoFirst: share(heard(list), (r) => r.tempoFirst),
    tempoTopTwo: share(heard(list), (r) => r.tempoTopTwo),
  };
}
console.log('By style (phone)');
for (const style of new Set(cutRows.map((r) => r.style)))
  console.log(
    line(
      `  ${style}`,
      cutRows.filter((r) => r.condition === 'phone' && r.style === style),
    ),
  );

if (writtenRows.length > 0) {
  console.log(
    '\nLoops as written: pop and modal pieces, whole cycles of the pattern from its first chord',
  );
  const written: Record<string, unknown> = {};
  for (const condition of CONDITIONS) {
    for (const cycles of [1, 2]) {
      const list = writtenRows.filter((r) => r.condition === condition && r.cycles === cycles);
      console.log(line(`${condition}, ${cycles} cycle${cycles > 1 ? 's' : ''}`, list));
    }
    const list = writtenRows.filter((r) => r.condition === condition);
    console.log(line(`${condition}, all`, list));
    written[condition] = summarize(list.map((r) => r.loop));
  }
  report.written = written;
}

/** Key exact and close over the loops with and without the reference tonic chord. */
function tonicLine(label: string, list: readonly Row[]) {
  const part = (withTonic: boolean) => {
    const subset = list.filter((r) => r.tonic === withTonic);
    const key = summarize(subset.map((r) => r.loop)).key;
    return [String(subset.length).padStart(5), percent(key?.exact), percent(key?.close)];
  };
  return [label.padEnd(28), ...part(true), ...part(false)].join(' ');
}
console.log('\nLoop key by whether the tonic chord sounds in the loop (phone)');
console.log(
  [
    'loops'.padEnd(28),
    ...['n', 'key', 'close', 'n', 'key', 'close'].map((h, i) => h.padStart(i % 3 ? 7 : 5)),
  ].join(' ') +
    '\n' +
    ' '.repeat(29) +
    'with tonic chord'.padEnd(20) +
    ' without',
);
const byTonic: Record<string, unknown> = {};
for (const bars of BAR_LENGTHS) {
  const list = cutRows.filter((r) => r.condition === 'phone' && r.bars === bars);
  console.log(tonicLine(`${bars} bars`, list));
  byTonic[`${bars} bars`] = {
    with: summarize(list.filter((r) => r.tonic).map((r) => r.loop)).key,
    without: summarize(list.filter((r) => !r.tonic).map((r) => r.loop)).key,
  };
}
const writtenPhone = writtenRows.filter((r) => r.condition === 'phone');
if (writtenPhone.length > 0) console.log(tonicLine('as written, all', writtenPhone));
report.byTonic = byTonic;

const audioSeconds = rows.reduce((sum, r) => sum + r.seconds, 0);
const analysisSeconds = rows.reduce((sum, r) => sum + r.analysisSeconds, 0);
const slowest = Math.max(...rows.map((r) => r.analysisSeconds));
console.log(
  `\nSpeed    loop analysis ${((1000 * analysisSeconds) / rows.length).toFixed(0)} ms per loop on average (mean length ${(audioSeconds / rows.length).toFixed(1)} s), slowest ${(1000 * slowest).toFixed(0)} ms`,
);
console.log(
  '\nchords: major/minor recall · key: exact · close: exact, a fifth away or relative · tempo1/tempo2: right tempo is the first / one of the first two readings · bars: downbeat F · (file): the file analysis on the same clip',
);
if (values.json) {
  writeFileSync(values.json, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Wrote ${values.json}`);
}
