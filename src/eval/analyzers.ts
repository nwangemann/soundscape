import { analyze, type Analysis, type Audio } from '../core/analysis.ts';
import { findCadences, labelNumerals } from '../core/harmony.ts';
import type { GroundTruth } from '../testset/score.ts';
import { referenceCadences, referenceNumerals } from './metrics.ts';

/** Something the harness can score. Only the oracle looks at the ground truth. */
export type Analyzer = (audio: Audio, truth: GroundTruth) => Analysis;

export const ANALYZERS = {
  /** The real analysis in `src/core`. */
  core: (audio) => analyze(audio),

  /** Copies the ground truth, so it must score 100%: a check on the harness itself. */
  oracle: (_audio, truth) => ({
    keys: truth.keys.map(({ start, end, tonic, mode }) => ({ start, end, tonic, mode })),
    chords: truth.chords.map(({ start, end, root, quality }) => ({
      start,
      end,
      chord: { root, quality },
    })),
    numerals: referenceNumerals(truth),
    cadences: referenceCadences(truth),
    tempo: truth.bpm,
    beats: truth.beats,
    ...(truth.sections && { sections: truth.sections }),
  }),

  /** Always C major, a C chord and 120 BPM: the floor any detector has to beat. */
  constant: (audio) => {
    const end = audio.samples.length / audio.sampleRate;
    const keys = [{ start: 0, end, tonic: 0, mode: 'major' }] as const;
    const chords = [{ start: 0, end, chord: { root: 0, quality: 'maj' } }] as const;
    const numerals = labelNumerals(chords, keys);
    return { keys, chords, numerals, cadences: findCadences(numerals), tempo: 120 };
  },
} satisfies Record<string, Analyzer>;

export type AnalyzerName = keyof typeof ANALYZERS;
