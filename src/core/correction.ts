import type { Analysis, ChordEstimate, Feel, KeyEstimate } from './analysis.ts';
import { tempoFromBeats } from './beat.ts';
import { sameChord, type Chord } from './chord.ts';
import {
  findCadences,
  labelNumerals,
  phraseEndsOf,
  romanNumeral,
  tonalityOf,
  type KeyOf,
} from './harmony.ts';
import { neighbourKeys } from './key.ts';
import type { Mode } from './mode.ts';

/**
 * The chords with the one at `index` replaced by a chord the listener set (`null` for no chord).
 * The corrected chord keeps its time span, is marked `userSet` and carries full confidence: the
 * listener's ear outranks the template match. An index outside the list changes nothing.
 */
export function correctChord(
  chords: readonly ChordEstimate[],
  index: number,
  chord: Chord | null,
): ChordEstimate[] {
  return chords.map((c, i) =>
    i === index ? { start: c.start, end: c.end, chord, confidence: 1, userSet: true } : c,
  );
}

/**
 * The chords with each run of the same chord (or of no chord) joined into one span, as a lead
 * sheet ties a held chord. A correction can leave two equal chords side by side (Em corrected to
 * G after a G); the theory should read one G, not I followed by I. The first chord's confidence
 * and source stand for the run.
 */
export function mergeRepeats(chords: readonly ChordEstimate[]): ChordEstimate[] {
  const out: ChordEstimate[] = [];
  for (const c of chords) {
    const last = out.at(-1);
    if (last && last.end >= c.start - 1e-6 && sameChord(last.chord, c.chord)) {
      out[out.length - 1] = { ...last, end: c.end };
    } else out.push(c);
  }
  return out;
}

/**
 * The analysis with new chords, and Roman numerals and cadences recomputed from them. The keys
 * are kept as detected: the chord-aware key step (`refineKeysWithChords`) also weighs the
 * recording's chroma, which is not kept after the analysis, and a single corrected chord seldom
 * outweighs the rest of the piece. Tempo and beats do not depend on the chords and are kept too.
 */
export function reharmonize(analysis: Analysis, chords: readonly ChordEstimate[]): Analysis {
  // Numerals are counted from the chords with repeats joined; the chords themselves stay one per
  // detected span, so the listener's edits keep pointing at the blocks they were made on.
  const numerals = labelNumerals(mergeRepeats(chords), analysis.keys ?? []);
  return {
    ...analysis,
    chords,
    numerals,
    cadences: findCadences(numerals, phraseEndsOf(analysis.sections)),
  };
}

/** A key as the listener names it: a tonic pitch class and a mode. */
export interface KeyChoice {
  readonly tonic: number;
  readonly mode: Mode;
}

/**
 * The key segments with the one at `index` set by the listener. It keeps its time span, is marked
 * `userSet` with full confidence, and loses its rival: the listener has settled the question. An
 * index outside the list changes nothing.
 */
export function correctKey(
  keys: readonly KeyEstimate[],
  index: number,
  key: KeyChoice,
): KeyEstimate[] {
  return keys.map((k, i) =>
    i === index
      ? {
          start: k.start,
          end: k.end,
          tonic: key.tonic,
          mode: key.mode,
          confidence: 1,
          userSet: true,
        }
      : k,
  );
}

/** A key the listener's own chord corrections point to, for one key segment. */
export interface KeySuggestion extends KeyChoice {
  /** Index of the key segment it would replace. */
  readonly index: number;
  /** How many of the listener's chords in the segment fit it, and how many fit the current key. */
  readonly fits: number;
  readonly fitsNow: number;
}

const keyChoice = (key: KeyOf): KeyChoice => ({ tonic: key.tonic, mode: key.tonality });

/** How many of the chords are diatonic in the key. */
const fit = (list: readonly (ChordEstimate & { chord: Chord })[], key: KeyOf) =>
  list.filter((c) => romanNumeral(c.chord, key)?.function === 'diatonic').length;

/**
 * A neighbour key (relative, a fifth either way, parallel) that the listener's corrected chords
 * fit better than the key detected for their segment, or undefined. It takes at least two chords
 * the listener set in the segment, and the neighbour must hold more of them diatonically than the
 * current key does; ties between neighbours go to the one more of all the segment's chords fit.
 * Segments the listener already set are left alone. Modal keys are compared as major or minor.
 */
export function suggestKey(analysis: Analysis): KeySuggestion | undefined {
  const keys = analysis.keys ?? [];
  const chords = analysis.chords ?? [];
  for (const [index, segment] of keys.entries()) {
    if (segment.userSet) continue;
    const inside = chords.filter(
      (c): c is ChordEstimate & { chord: Chord } =>
        c.chord !== null &&
        (c.start + c.end) / 2 >= segment.start &&
        (c.start + c.end) / 2 < segment.end,
    );
    const mine = inside.filter((c) => c.userSet);
    if (mine.length < 2) continue;
    const [current, ...others] = neighbourKeys({
      tonic: segment.tonic,
      tonality: tonalityOf(segment.mode),
    });
    if (!current) continue;
    const fitsNow = fit(mine, current);
    let best: { key: KeyOf; fits: number; all: number } | undefined;
    for (const key of others) {
      const fits = fit(mine, key);
      const all = fit(inside, key);
      if (!best || fits > best.fits || (fits === best.fits && all > best.all))
        best = { key, fits, all };
    }
    if (best && best.fits > fitsNow && best.fits >= 2) {
      return { index, ...keyChoice(best.key), fits: best.fits, fitsNow };
    }
  }
  return undefined;
}

/** How the listener places the bars: beats in a bar and a time a bar starts at. */
export interface BarChoice {
  readonly beatsPerBar: number;
  /** Seconds; the nearest beat becomes a downbeat. */
  readonly anchor: number;
}

/** Index of the beat nearest to `time`; -1 when there are no beats. */
function nearestBeat(beats: readonly number[], time: number): number {
  let best = -1;
  for (const [i, beat] of beats.entries()) {
    const current = beats[best];
    if (current === undefined || Math.abs(beat - time) < Math.abs(current - time)) best = i;
  }
  return best;
}

/** Every `beatsPerBar`-th beat, running both ways from the beat at `anchor`. */
function barsFrom(beats: readonly number[], beatsPerBar: number, anchor: number): number[] {
  return beats.filter((_, i) => (((i - anchor) % beatsPerBar) + beatsPerBar) % beatsPerBar === 0);
}

/**
 * The analysis with bars the listener placed: the beat nearest `anchor` becomes a downbeat and
 * downbeats run both ways from it every `beatsPerBar` beats. The bars are marked `barsUserSet`
 * with full confidence. Beats, chords and sections are kept (sections are snapped to bars only
 * during the analysis). Without beats, or with a meter under 1, nothing changes.
 */
export function correctBars(analysis: Analysis, bars: BarChoice): Analysis {
  const beats = analysis.beats ?? [];
  const meter = Math.round(bars.beatsPerBar);
  const anchor = nearestBeat(beats, bars.anchor);
  if (anchor < 0 || meter < 1) return analysis;
  return {
    ...analysis,
    downbeats: barsFrom(beats, meter, anchor),
    beatsPerBar: meter,
    barConfidence: 1,
    barsUserSet: true,
  };
}

/**
 * The analysis with the feel the listener set: the beat divides in two (`simple`) or three
 * (`compound`). It changes the label only: beats, tempo and bars are kept, so a beat read at three
 * halves of the real one is fixed by tapping first. Marked `feelUserSet`.
 */
export function correctFeel(analysis: Analysis, feel: Feel): Analysis {
  return { ...analysis, feel, feelUserSet: true };
}

/**
 * The analysis with the beat halved or doubled, for a tracker that locked onto twice or half the
 * felt pulse. Half keeps every other beat, on the phase that holds the first downbeat (the first
 * beat when there are no bars); double puts a beat midway between each pair. The tempo is
 * measured again from the new beats. Beats per bar is kept, so the downbeats are rebuilt from the
 * first one: a bar of four beats at half-time lasts twice as long. Chords are untouched.
 * Fewer than two beats change nothing.
 */
export function rescaleBeats(analysis: Analysis, scale: 'half' | 'double'): Analysis {
  const beats = analysis.beats ?? [];
  if (beats.length < 2) return analysis;
  const firstBar = analysis.downbeats?.[0];
  const phase = firstBar === undefined ? 0 : nearestBeat(beats, firstBar) % 2;
  const rescaled =
    scale === 'half'
      ? beats.filter((_, i) => i % 2 === phase)
      : beats.flatMap((beat, i) => {
          const next = beats[i + 1];
          return next === undefined ? [beat] : [beat, (beat + next) / 2];
        });
  const factor = scale === 'half' ? 0.5 : 2;
  const tempo =
    tempoFromBeats(rescaled) ??
    (analysis.tempo === undefined ? undefined : analysis.tempo * factor);
  const meter = analysis.beatsPerBar;
  const anchor = firstBar === undefined ? -1 : nearestBeat(rescaled, firstBar);
  return {
    ...analysis,
    beats: rescaled,
    ...(tempo !== undefined && { tempo }),
    ...(meter !== undefined &&
      anchor >= 0 && { downbeats: barsFrom(rescaled, meter, anchor), barsUserSet: true }),
  };
}

/** Fewest kept taps that set a tempo. */
export const MIN_TAPS = 4;
/** A tap gap further than this share from the median gap is a stray tap. */
const TAP_TOLERANCE = 0.4;

/** The median of `values`, which must not be empty. */
function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/** A beat grid read from taps: its period and where a beat falls, in seconds. */
export interface TapGrid {
  readonly period: number;
  /** A beat time, from 0 up to the period. */
  readonly phase: number;
  /** The taps kept. */
  readonly kept: number;
}

/**
 * The beat grid a listener tapped (ADR 0030): the median gap between taps gives the period, and a
 * gap more than 40% off it marks a stray tap, whose gaps are dropped. The phase is the circular
 * mean of the kept taps against the period. Taps are media times (seconds into the recording),
 * so taps at any playback speed give the recording's own tempo. Undefined with fewer than
 * `MIN_TAPS` taps kept.
 */
export function tapGrid(taps: readonly number[]): TapGrid | undefined {
  const sorted = taps.toSorted((a, b) => a - b);
  const gaps = sorted.slice(1).map((tap, i) => tap - (sorted[i] ?? 0));
  if (gaps.length === 0) return undefined;
  const typical = median(gaps);
  if (!(typical > 0)) return undefined;
  const fits = gaps.map((gap) => Math.abs(gap - typical) <= TAP_TOLERANCE * typical);
  // A tap is kept when a gap on either side of it fits.
  const kept = sorted.filter((_, i) => fits[i - 1] === true || fits[i] === true);
  if (kept.length < MIN_TAPS) return undefined;
  const period = median(gaps.filter((_, i) => fits[i]));
  let x = 0;
  let y = 0;
  for (const tap of kept) {
    const angle = (2 * Math.PI * tap) / period;
    x += Math.cos(angle);
    y += Math.sin(angle);
  }
  const turn = Math.atan2(y, x) / (2 * Math.PI);
  const phase = (((turn % 1) + 1) % 1) * period;
  // A phase a rounding error short of the period is a beat at zero.
  return { period, phase: period - phase < 1e-9 ? 0 : phase, kept: kept.length };
}

/**
 * The analysis with a beat grid tapped by the listener, for when the tracker found the wrong
 * tempo or phase: uniform beats at the tapped period and phase from the start of the recording
 * to its end (the last beat, chord or tap), the tempo from the period, and beats per bar kept
 * with the first bar on the new beat nearest the old first bar, as `rescaleBeats` does. A uniform
 * grid ignores tempo drift; untapped, the tracker's beats stay. Chords are untouched. Fewer than
 * `MIN_TAPS` kept taps change nothing.
 */
export function retimeBeats(analysis: Analysis, taps: readonly number[]): Analysis {
  const grid = tapGrid(taps);
  if (!grid) return analysis;
  const end = Math.max(analysis.beats?.at(-1) ?? 0, analysis.chords?.at(-1)?.end ?? 0, ...taps);
  const count = Math.floor((end - grid.phase) / grid.period) + 1;
  const beats = Array.from({ length: Math.max(0, count) }, (_, i) => grid.phase + i * grid.period);
  const meter = analysis.beatsPerBar;
  const firstBar = analysis.downbeats?.[0] ?? beats[0] ?? 0;
  const anchor = nearestBeat(beats, firstBar);
  return {
    ...analysis,
    beats,
    tempo: 60 / grid.period,
    ...(meter !== undefined && anchor >= 0 && { downbeats: barsFrom(beats, meter, anchor) }),
    barsUserSet: true,
  };
}
