// The printable chord chart: the chords in reading order, one row per section of the form, each
// with its numeral, how many beats it lasts and any cadence it completes. No React and no DOM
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

/** A row of the chart: one section of the form, or the whole piece when it has no sections. */
export interface ChartRow {
  /** "A", or "A 2" for its second appearance; absent without sections. */
  readonly label?: string;
  readonly cells: readonly ChartCell[];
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
  if (bands.length === 0) return cells.length > 0 ? [{ cells }] : [];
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
  return rows.filter((row) => row.cells.length > 0);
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
