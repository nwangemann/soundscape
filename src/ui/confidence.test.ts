import { describe, expect, it } from 'vitest';
import { chordConfidenceText, confidenceLevel } from './confidence.ts';

describe('confidenceLevel', () => {
  it('splits 0–1 into low, medium and high at 0.25 and 0.5', () => {
    expect([0, 0.24, 0.25, 0.49, 0.5, 1].map(confidenceLevel)).toEqual([
      'low',
      'low',
      'medium',
      'medium',
      'high',
      'high',
    ]);
  });

  it('gives no level without a confidence', () => {
    expect(confidenceLevel(undefined)).toBeUndefined();
    expect(confidenceLevel(Number.NaN)).toBeUndefined();
  });
});

describe('chordConfidenceText', () => {
  it('says plainly when another chord fits almost as well', () => {
    expect(chordConfidenceText('low')).toBe('unsure: another chord fits almost as well');
    expect(chordConfidenceText('high')).toBe('clear match');
    expect(chordConfidenceText(undefined)).toBeUndefined();
  });
});
