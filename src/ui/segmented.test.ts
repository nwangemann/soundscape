import { describe, expect, it } from 'vitest';
import { arcCurve, arcPath, pointAtDistance, stopDistances } from './segmented.ts';

describe('arcPath', () => {
  it('runs from the first segment centre to the last, rising above them', () => {
    expect(arcPath(4, 40, 30, 10)).toBe('M 20 15 C 60 1.67 100 1.67 140 15');
  });

  it('is a straight line with no lift', () => {
    expect(arcPath(3, 40, 30, 0)).toBe('M 20 15 C 46.67 15 73.33 15 100 15');
  });

  it('peaks at the lift asked for', () => {
    const curve = arcCurve(5, 40, 30, 10);
    expect(pointAtDistance(curve, 50).y).toBeCloseTo(5, 1);
  });
});

describe('stopDistances', () => {
  for (const count of [2, 3, 4, 5, 6, 8]) {
    it(`puts each of ${String(count)} stops over its segment centre`, () => {
      const segment = 40;
      const stops = stopDistances(count, segment, 30);
      expect(stops).toHaveLength(count);
      expect(stops[0]).toBe(0);
      expect(stops.at(-1)).toBe(100);
      const curve = arcCurve(count, segment, 30);
      stops.forEach((d, k) => {
        expect(Math.abs(pointAtDistance(curve, d).x - segment * (k + 0.5))).toBeLessThan(0.5);
      });
    });
  }

  it('differs from equal spacing along an arc', () => {
    // The arc climbs steeply near its ends, so the second of four stops comes after a third.
    const stops = stopDistances(4, 40, 30, 10);
    expect(stops[1]).toBeGreaterThan(33.5);
    expect(stops[2]).toBeCloseTo(100 - (stops[1] ?? 0), 6);
  });

  it('is equal spacing along a straight line', () => {
    const stops = stopDistances(5, 40, 30, 0);
    stops.forEach((d, k) => expect(d).toBeCloseTo(k * 25, 1));
  });

  it('has one stop for one option', () => {
    expect(stopDistances(1, 40, 30)).toEqual([0]);
  });
});
