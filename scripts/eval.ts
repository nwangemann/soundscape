// Score an analyzer on the rendered test set: key, chords (MajMin WCSR), numerals, cadences,
// tempo, beats, downbeats, meter and feel, sections and speed.
// Usage: npm run eval [-- --analyzer core|oracle|bars44|constant|midi|musicxml|mxl|repeats] [--set testset] [--json results.json]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { Audio } from '../src/core/analysis.ts';
import { ANALYZERS, type AnalyzerName } from '../src/eval/analyzers.ts';
import {
  BEAT_LEVELS,
  CONFIDENCE_EDGES,
  scorePiece,
  summarize,
  TEMPO_TOLERANCE,
  type BeatLevel,
  type ConfidenceBin,
  type PieceScore,
  type Summary,
} from '../src/eval/metrics.ts';
import type { GroundTruth } from '../src/testset/score.ts';
import { decodeWav } from '../src/testset/wav.ts';

const { values } = parseArgs({
  options: {
    analyzer: { type: 'string', default: 'core' },
    set: { type: 'string', default: 'testset' },
    json: { type: 'string' },
  },
});
const name = values.analyzer;
if (!(name in ANALYZERS)) {
  console.error(`Unknown analyzer "${name}". Choose one of: ${Object.keys(ANALYZERS).join(', ')}`);
  process.exit(1);
}
const analyzer = ANALYZERS[name as AnalyzerName];
const indexPath = join(values.set, 'index.json');
if (!existsSync(indexPath)) {
  console.error(`No test set at ${values.set}/. Run "npm run testset" first.`);
  process.exit(1);
}

interface IndexEntry {
  id: string;
  audio: string;
  truth: string;
}
const index = JSON.parse(readFileSync(indexPath, 'utf8')) as { pieces: IndexEntry[] };
if (index.pieces.length === 0) {
  console.error(`No pieces in ${indexPath}: nothing to score (are the labels filled in?).`);
  process.exit(1);
}

/** Mix all channels down to mono. */
function loadAudio(path: string): Audio {
  const { sampleRate, channels } = decodeWav(readFileSync(path));
  const length = channels[0]?.length ?? 0;
  const samples = new Float32Array(length);
  for (const channel of channels) {
    for (let i = 0; i < length; i++)
      samples[i] = (samples[i] ?? 0) + (channel[i] ?? 0) / channels.length;
  }
  return { samples, sampleRate };
}

const percent = (x: number | undefined) => (x === undefined ? '—' : `${(100 * x).toFixed(1)}%`);
const pad = (text: string, width: number) => text.padEnd(width);
const padLeft = (text: string, width: number) => text.padStart(width);

const rows: {
  id: string;
  style: string;
  score: PieceScore;
  audioSeconds: number;
  analysisSeconds: number;
}[] = [];
for (const entry of index.pieces) {
  const truth = JSON.parse(readFileSync(join(values.set, entry.truth), 'utf8')) as GroundTruth;
  const audio = loadAudio(join(values.set, entry.audio));
  const started = performance.now();
  const analysis = await analyzer(audio, truth);
  const analysisSeconds = (performance.now() - started) / 1000;
  rows.push({
    id: entry.id,
    style: truth.style,
    score: scorePiece(truth, analysis),
    audioSeconds: audio.samples.length / audio.sampleRate,
    analysisSeconds,
  });
}

/** Short names for the beat levels in the table and summary. */
const LEVEL_NAMES: Record<BeatLevel, string> = {
  right: 'right',
  offbeat: 'off-beat',
  double: '×2',
  half: '×1/2',
  threeHalves: '×3/2',
  twoThirds: '×2/3',
  other: 'other',
};

/** "right 76, off-beat 47, ×3/2 14", leaving out levels no piece is at. */
const describeLevels = (levels: Readonly<Record<BeatLevel, number>>) =>
  BEAT_LEVELS.filter((level) => levels[level] > 0)
    .map((level) => `${LEVEL_NAMES[level]} ${levels[level]}`)
    .join(', ');

const widthId = Math.max(...rows.map((r) => r.id.length), 5);
const header = [
  pad('piece', widthId),
  padLeft('key', 7),
  padLeft('mirex', 7),
  padLeft('majmin', 7),
  padLeft('root', 7),
  padLeft('roman', 7),
  padLeft('cad', 7),
  padLeft('bpm', 7),
  padLeft('err', 7),
  padLeft('beatF', 7),
  padLeft('level', 11),
  padLeft('dbF', 7),
  padLeft('bar', 4),
  padLeft('feel', 4),
  padLeft('sec3', 7),
  padLeft('time', 7),
].join('  ');
console.log(`Analyzer: ${name}   Test set: ${values.set}/ (${rows.length} pieces)\n`);
console.log(header);
console.log('-'.repeat(header.length));
for (const { id, score, analysisSeconds } of rows) {
  console.log(
    [
      pad(id, widthId),
      padLeft(percent(score.key?.exact), 7),
      padLeft(score.key ? score.key.mirex.toFixed(2) : '—', 7),
      padLeft(percent(score.chords?.majMin), 7),
      padLeft(percent(score.chords?.root), 7),
      padLeft(percent(score.numerals?.accuracy), 7),
      padLeft(score.cadences ? `${score.cadences.hits}/${score.cadences.reference}` : '—', 7),
      padLeft(score.tempo ? score.tempo.estimate.toFixed(1) : '—', 7),
      padLeft(score.tempo ? percent(score.tempo.error) : '—', 7),
      padLeft(percent(score.beats?.fMeasure), 7),
      padLeft(score.beatLevel ? LEVEL_NAMES[score.beatLevel.level] : '—', 11),
      padLeft(percent(score.downbeats?.fMeasure), 7),
      padLeft(score.meter ? String(score.meter.estimate) : '—', 4),
      padLeft(score.feel ? (score.feel.estimate === 'compound' ? '3' : '2') : '—', 4),
      padLeft(percent(score.sections?.boundaryF[1]), 7),
      padLeft(`${analysisSeconds.toFixed(2)}s`, 7),
    ].join('  '),
  );
}

const describe = (summary: Summary) =>
  [
    `key exact ${percent(summary.key?.exact)}, close ${percent(summary.key?.close)}, MIREX ${summary.key ? summary.key.mirex.toFixed(3) : '—'}`,
    `chords MajMin ${percent(summary.chords?.majMin)}, root ${percent(summary.chords?.root)}`,
    `numerals ${percent(summary.numerals?.accuracy)}, cadence F ${percent(summary.cadences?.fMeasure)} (P ${percent(summary.cadences?.precision)}, R ${percent(summary.cadences?.recall)}, ${summary.cadences?.reference ?? 0} cadences)`,
    `tempo within ${TEMPO_TOLERANCE * 100}% ${percent(summary.tempo?.correct)} (any octave ${percent(summary.tempo?.correctAnyOctave)}), mean error ${percent(summary.tempo?.meanError)} over ${summary.tempo?.pieces ?? 0} pieces with an audible beat`,
    `beat F ${percent(summary.beats?.fMeasure)}${summary.beats ? ` (at the best level and phase ${percent(summary.beats.fAnyLevel)}; ${describeLevels(summary.beats.levels)})` : ''}`,
    ...(summary.downbeats
      ? [
          `downbeat F ${percent(summary.downbeats.fMeasure)} · meter ${percent(summary.meter?.correct)} over ${summary.meter?.pieces ?? 0} pieces at the right tempo`,
        ]
      : []),
    ...(summary.feel
      ? [
          summary.feel.correct === undefined
            ? `feel: ${summary.feel.compound} of ${summary.feel.pieces} pieces read compound`
            : `feel ${percent(summary.feel.correct)} over ${summary.feel.labelled} pieces (${summary.feel.compound} of ${summary.feel.pieces} read compound)`,
        ]
      : []),
    ...(summary.sections
      ? [
          `sections: boundary F ${percent(summary.sections.boundaryF[0])} at ±0.5 s, ${percent(summary.sections.boundaryF[1])} at ±3 s, pairwise label F ${percent(summary.sections.pairwiseF)} over ${summary.sections.pieces} pieces with a form`,
        ]
      : []),
  ].join(' · ');

/** "0–25%: 41.0% right over 12% of the time · …", or undefined when nothing carries confidence. */
const describeBins = (bins: readonly ConfidenceBin[] | undefined) => {
  if (!bins) return undefined;
  const total = bins.reduce((sum, b) => sum + b.seconds, 0);
  return bins
    .map((bin, i) => {
      const range = `${100 * (CONFIDENCE_EDGES[i - 1] ?? 0)}–${100 * (CONFIDENCE_EDGES[i] ?? 1)}%`;
      const accuracy = bin.seconds === 0 ? '—' : percent(bin.correct / bin.seconds);
      return `${range}: ${accuracy} right over ${percent(total === 0 ? 0 : bin.seconds / total)} of the time`;
    })
    .join(' · ');
};

const overall = summarize(rows.map((r) => r.score));
console.log('\nBy style');
const styles = [...new Set(rows.map((r) => r.style))];
const byStyle = Object.fromEntries(
  styles.map((style) => [
    style,
    summarize(rows.filter((r) => r.style === style).map((r) => r.score)),
  ]),
);
for (const style of styles) {
  const summary = byStyle[style];
  if (summary) console.log(`  ${pad(style, 20)} ${describe(summary)}`);
}

const audioMinutes = rows.reduce((sum, r) => sum + r.audioSeconds, 0) / 60;
const analysisTotal = rows.reduce((sum, r) => sum + r.analysisSeconds, 0);
const perFourMinutes = (analysisTotal / audioMinutes) * 4;
console.log(`\nOverall  ${describe(overall)}`);
const chordBins = describeBins(overall.chords?.byConfidence);
const keyBins = describeBins(overall.key?.byConfidence);
if (chordBins) console.log(`Chord MajMin by confidence  ${chordBins}`);
if (keyBins) console.log(`Key exact by confidence     ${keyBins}`);
console.log(
  `Speed    ${analysisTotal.toFixed(2)} s for ${audioMinutes.toFixed(1)} min of audio → ${perFourMinutes.toFixed(2)} s per 4-minute song`,
);
console.log(
  '\nGate (on real recordings, ADR 0011): key exact ≥ 70%, close ≥ 85% · MajMin ≥ 60% · tempo within 4% · < 20 s per 4-minute song',
);

if (values.json) {
  const report = {
    analyzer: name,
    overall,
    byStyle,
    speed: { audioMinutes, analysisSeconds: analysisTotal, perFourMinutes },
    pieces: rows,
  };
  writeFileSync(values.json, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Wrote ${values.json}`);
}
