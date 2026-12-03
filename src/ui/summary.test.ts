import { describe, expect, it } from 'vitest';
import type { KeyEstimate } from '@/core/analysis.ts';
import type { Mode } from '@/core/mode.ts';
import {
  formatDuration,
  formatMeter,
  formatTempo,
  keySuggestionText,
  mainKey,
  summarizeKeys,
} from './summary.ts';

const key = (start: number, end: number, tonic: number, mode: Mode): KeyEstimate => ({
  start,
  end,
  tonic,
  mode,
});

describe('mainKey', () => {
  it('picks the segment that covers the most time', () => {
    const keys = [key(0, 10, 9, 'minor'), key(10, 40, 2, 'major'), key(40, 50, 9, 'minor')];
    expect(mainKey(keys)).toBe(keys[1]);
  });

  it('keeps the first segment on a tie and gives nothing for no keys', () => {
    const keys = [key(0, 10, 0, 'major'), key(10, 20, 7, 'major')];
    expect(mainKey(keys)).toBe(keys[0]);
    expect(mainKey([])).toBeUndefined();
    expect(mainKey(undefined)).toBeUndefined();
  });
});

const hint = (tonic: number, mode: 'major' | 'minor') =>
  summarizeKeys([{ ...key(0, 30, 10, 'major'), confidence: 0.1, rival: { tonic, mode } }]).hint;

describe('summarizeKeys', () => {
  it('rates the main key and warns in plain words when it is uncertain', () => {
    const sure = { ...key(0, 30, 7, 'major'), confidence: 0.8 };
    const unsure = { ...key(0, 30, 7, 'major'), confidence: 0.1 };
    expect(summarizeKeys([sure])).toEqual({ name: 'G major', confidence: 'high' });
    expect(summarizeKeys([unsure])).toEqual({
      name: 'G major',
      confidence: 'low',
      hint: 'uncertain: a closely related key (relative, a fifth away or parallel) fits almost as well',
    });
  });

  it('names the rival key and how it relates when the analysis gives one', () => {
    expect(hint(7, 'minor')).toBe(
      'uncertain: G minor (the relative minor, with the same notes) fits almost as well',
    );
    expect(hint(5, 'major')).toBe('uncertain: F major (a fifth above) fits almost as well');
    expect(hint(3, 'major')).toBe('uncertain: Eb major (a fifth below) fits almost as well');
    expect(hint(10, 'minor')).toBe(
      'uncertain: Bb minor (the parallel minor, on the same home note) fits almost as well',
    );
  });

  it('names a single key with its mode', () => {
    expect(summarizeKeys([key(0, 30, 9, 'minor')])).toEqual({ name: 'A minor' });
    expect(summarizeKeys([key(0, 30, 2, 'dorian')])).toEqual({ name: 'D dorian' });
  });

  it('spells flat keys with flats, as the chords and explanations do', () => {
    expect(summarizeKeys([key(0, 30, 10, 'major')])).toEqual({ name: 'Bb major' });
    expect(summarizeKeys([key(0, 30, 6, 'major')])).toEqual({ name: 'Gb major' });
    expect(summarizeKeys([key(0, 30, 6, 'minor')])).toEqual({ name: 'F# minor' });
  });

  it('notes the other keys in the order they appear, once each', () => {
    const keys = [
      key(0, 30, 7, 'major'),
      key(30, 40, 2, 'major'),
      key(40, 60, 7, 'major'),
      key(60, 70, 4, 'minor'),
      key(70, 75, 2, 'major'),
    ];
    expect(summarizeKeys(keys)).toEqual({
      name: 'G major',
      note: 'modulates to D major and E minor',
    });
  });

  it('lists three or more keys with commas', () => {
    const keys = [
      key(0, 50, 0, 'major'),
      key(50, 55, 7, 'major'),
      key(55, 60, 9, 'minor'),
      key(60, 65, 5, 'major'),
    ];
    expect(summarizeKeys(keys).note).toBe('modulates to G major, A minor and F major');
  });

  it('gives no note when repeated segments share one key', () => {
    expect(summarizeKeys([key(0, 10, 9, 'minor'), key(10, 20, 9, 'minor')])).toEqual({
      name: 'A minor',
    });
  });

  it('says unknown when no key was found', () => {
    expect(summarizeKeys(undefined)).toEqual({ name: 'Unknown' });
    expect(summarizeKeys([])).toEqual({ name: 'Unknown' });
  });
});

describe('formatTempo', () => {
  it('rounds to whole beats per minute', () => {
    expect(formatTempo(112)).toBe('112 BPM');
    expect(formatTempo(97.6)).toBe('98 BPM');
  });

  it('says unknown when there is no usable tempo', () => {
    expect(formatTempo(undefined)).toBe('Unknown');
    expect(formatTempo(Number.NaN)).toBe('Unknown');
    expect(formatTempo(0)).toBe('Unknown');
  });
});

describe('formatDuration', () => {
  it('keeps a tenth of a second under ten seconds', () => {
    expect(formatDuration(0.04)).toBe('0.0 s');
    expect(formatDuration(1.63)).toBe('1.6 s');
    expect(formatDuration(9.94)).toBe('9.9 s');
  });

  it('rounds to whole seconds under a minute', () => {
    expect(formatDuration(9.96)).toBe('10 s');
    expect(formatDuration(42.4)).toBe('42 s');
    expect(formatDuration(59.4)).toBe('59 s');
  });

  it('adds minutes from one minute on', () => {
    expect(formatDuration(59.6)).toBe('1 min');
    expect(formatDuration(65)).toBe('1 min 5 s');
    expect(formatDuration(125.2)).toBe('2 min 5 s');
  });
});

describe('key corrections in the header', () => {
  it('flags a key the listener set and words the suggestion', () => {
    expect(summarizeKeys([{ ...key(0, 30, 4, 'minor'), confidence: 1, userSet: true }])).toEqual({
      name: 'E minor',
      confidence: 'high',
      userSet: true,
    });
    expect(keySuggestionText('C major', 'G major')).toBe(
      'Your corrected chords fit C major better than G major.',
    );
  });
});

describe('formatMeter', () => {
  it('names the beats in a bar', () => {
    expect(formatMeter(4)).toBe('4 beats per bar');
    expect(formatMeter(1)).toBe('1 beat per bar');
  });
});
