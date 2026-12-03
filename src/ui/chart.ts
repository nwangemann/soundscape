// The printable chord chart: the chords in reading order, one row per section of the form, each
// with its numeral, how many beats it lasts and any cadence it completes; with bars, each row is
// laid out bar by bar. No React and no DOM
// types, so it is unit-tested in Node.
import type { Analysis } from '@/core/analysis.ts';
import type { CadenceType } from '@/core/harmony.ts';
import { layoutBlocks, sectionBands, timelineLength } from './timeline.ts';

/** One chord on the chart; a chord held across a correction's repeat is one cell. */
export interface ChartCell {
  readonly start: number;
  readonly end: number;
  readonly name: string;
  readonly numeral?: string;
  /** Beats it lasts, when the analysis has beats. */
  readonly beats?: number;
  /** The cadence this chord completes. */
  readonly cadence?: CadenceType;
  /** The listener set this chord. */
  readonly userSet?: true;
  /** Another chord fits almost as well. */
  readonly unsure?: true;
}

/** A bar held entirely on the chord before it, printed "%". */
export interface RepeatCell {
  readonly repeat: true;
}

/** One bar of a row: the chords that start in it, or a repeat sign. Bar 0 is a pickup. */
export interface ChartBar {
  readonly number: number;
  readonly cells: readonly (ChartCell | RepeatCell)[];
}

/** A row of the chart: one section of the form, or the whole piece when it has no sections. */
export interface ChartRow {
  /** "A", or "A 2" for its second appearance; absent without sections. */
  readonly label?: string;
  readonly cells: readonly ChartCell[];
  /** The same chords bar by bar, when the analysis has downbeats. */
  readonly bars?: readonly ChartBar[];
}

const SAME_TIME = 1e-6;

/** Beats that fall in [start, end). */
function beatsIn(beats: readonly number[], start: number, end: number): number {
  return beats.filter((b) => b >= start - SAME_TIME && b < end - SAME_TIME).length;
}

/**
 * Lay the analysis out as a chord chart. Chords take their names and numerals as on the timeline
 * (`layoutBlocks`); a block that holds on the chord before it joins that cell, and "no chord" at
 * the very start or end is left out. Each cell goes in the row of the section where it starts.
 */
export function chordChart(analysis: Analysis): ChartRow[] {
  const chords = analysis.chords ?? [];
  const length = timelineLength(chords, undefined);
  const blocks = layoutBlocks(chords, analysis.numerals ?? [], length, analysis.keys);
  // Silence before the first chord and after the last is not part of the chart.
  const first = chords.findIndex((c) => c.chord !== null);
  const last = chords.findLastIndex((c) => c.chord !== null);
  const merged: { -readonly [K in keyof ChartCell]: ChartCell[K] }[] = [];
  for (const block of blocks.slice(first, last + 1)) {
    const previous = merged.at(-1);
    if (block.continues && previous) {
      previous.end = block.end;
      if (block.userSet) previous.userSet = true;
      continue;
    }
    merged.push({
      start: block.start,
      end: block.end,
      name: block.name,
      ...(block.numeral && { numeral: block.numeral }),
      ...(block.userSet && { userSet: true as const }),
      ...(block.level === 'low' && { unsure: true as const }),
    });
  }
  const beats = analysis.beats;
  const cells: ChartCell[] = merged.map((cell) => {
    const cadence = analysis.cadences?.find((c) => Math.abs(c.time - cell.start) < SAME_TIME);
    return {
      ...cell,
      ...(beats && beats.length > 0 && { beats: beatsIn(beats, cell.start, cell.end) }),
      ...(cadence && { cadence: cadence.type }),
    };
  });

  const bands = sectionBands(analysis.sections ?? [], length);
  if (bands.length === 0) return withBars(cells.length > 0 ? [{ cells }] : [], analysis.downbeats);
  const rows = bands.map((band, i) => ({
    label: band.occurrence > 1 ? `${band.label} ${band.occurrence}` : band.label,
    cells: cells.filter((c) => {
      const isFirst = i === 0 && c.start < band.start;
      const isLast = i === bands.length - 1 && c.start >= band.end;
      return (
        isFirst || isLast || (band.start - SAME_TIME <= c.start && c.start < band.end - SAME_TIME)
      );
    }),
  }));
  return withBars(
    rows.filter((row) => row.cells.length > 0),
    analysis.downbeats,
  );
}

interface BarSpan {
  readonly number: number;
  readonly start: number;
  readonly end: number;
}

/**
 * The bars from the downbeats to the end of the last chord, numbered from 1, with a bar 0 for
 * chords that start before the first downbeat.
 */
function barSpans(downbeats: readonly number[], first: number, last: number): BarSpan[] {
  const spans: BarSpan[] = [];
  const opening = downbeats[0];
  if (opening === undefined) return spans;
  if (first < opening - SAME_TIME) spans.push({ number: 0, start: first, end: opening });
  downbeats.forEach((start, i) => {
    if (start >= last - SAME_TIME) return;
    spans.push({ number: i + 1, start, end: Math.min(downbeats[i + 1] ?? last, last) });
  });
  return spans;
}

/** Whether `time` falls in the bar. */
function inBar(time: number, bar: BarSpan): boolean {
  return bar.start - SAME_TIME <= time && time < bar.end - SAME_TIME;
}

/**
 * Add the bar-by-bar layout to each row: a chord goes in the bar where it starts, and a bar in
 * which nothing starts but is held throughout on one chord is a repeat. A row holds the bars that
 * start inside it and any bar in which one of its chords starts, so a section that begins mid-bar
 * shares that bar with the row before, each showing its own chords.
 */
function withBars(rows: ChartRow[], downbeats: readonly number[] | undefined): ChartRow[] {
  const all = rows.flatMap((row) => row.cells);
  const firstCell = all[0];
  const lastCell = all.at(-1);
  if (!downbeats || downbeats.length === 0 || !firstCell || !lastCell) return rows;
  const spans = barSpans(downbeats, firstCell.start, lastCell.end);
  return rows.map((row, r) => {
    const rowStart = r === 0 ? -Infinity : (row.cells[0]?.start ?? Infinity);
    const rowEnd = rows[r + 1]?.cells[0]?.start ?? Infinity;
    const bars = spans.flatMap((bar): ChartBar[] => {
      const starting = row.cells.filter((cell) => inBar(cell.start, bar));
      const inside = bar.start >= rowStart - SAME_TIME && bar.start < rowEnd - SAME_TIME;
      if (starting.length === 0 && !inside) return [];
      if (starting.length > 0) return [{ number: bar.number, cells: starting }];
      const held = all.some((c) => c.start < bar.start + SAME_TIME && c.end > bar.end - SAME_TIME);
      return [{ number: bar.number, cells: held ? [{ repeat: true }] : [] }];
    });
    return { ...row, bars };
  });
}

/** Whether a bar's cell is a repeat sign rather than a chord. */
export function isRepeat(cell: ChartCell | RepeatCell): cell is RepeatCell {
  return 'repeat' in cell;
}

const CADENCE_ABBREVIATIONS: Readonly<Record<CadenceType, string>> = {
  authentic: 'Authentic',
  plagal: 'Plagal',
  deceptive: 'Deceptive',
  half: 'Half',
};

/** The short cadence name printed on the chart. */
export function cadenceTag(type: CadenceType): string {
  return CADENCE_ABBREVIATIONS[type];
}

/** A name for an exported file: the analysed file's name without its extension, then `suffix`. */
export function exportFileName(fileName: string, suffix: string): string {
  const dot = fileName.lastIndexOf('.');
  const base = (dot > 0 ? fileName.slice(0, dot) : fileName).trim() || 'soundscape';
  return `${base}-${suffix}`;
}
