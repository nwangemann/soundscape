/**
 * Geometry for the segmented control's comet thumb. The thumb travels along a shallow arc through
 * the centres of the segments (CSS `offset-path`), and each option's stop is a distance along that
 * arc. Equal percentages do not land on equal x along a cubic, so the stops are found by sampling
 * the curve's length.
 */

/** A point in the control's own pixels, origin at its top-left corner. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A cubic Bézier: start, two control points, end. */
export type Cubic = readonly [Point, Point, Point, Point];

/** How many pieces the curve is cut into when measuring its length. */
const SAMPLES = 512;

/** How high the arc rises above the segments' centre line, as a share of the height. */
export const ARC_LIFT = 1 / 3;

/**
 * The arc through the first and last segment centres, rising `lift` pixels at its middle. A cubic
 * whose two control points sit `k` above the chord peaks at `0.75 k`, so they sit at `lift / 0.75`.
 * With one option, or no lift, the path is a straight line.
 */
export function arcCurve(
  count: number,
  segment: number,
  height: number,
  lift = height * ARC_LIFT,
): Cubic {
  const y = height / 2;
  const x0 = segment / 2;
  const x1 = segment * (Math.max(count, 1) - 0.5);
  const third = (x1 - x0) / 3;
  const rise = count > 1 ? lift / 0.75 : 0;
  return [
    { x: x0, y },
    { x: x0 + third, y: y - rise },
    { x: x1 - third, y: y - rise },
    { x: x1, y },
  ];
}

/** A coordinate rounded to hundredths of a pixel. */
const n = (v: number) => String(Math.round(v * 100) / 100);

/** The arc as an SVG path, for `offset-path: path(…)`. */
export function arcPath(
  count: number,
  segment: number,
  height: number,
  lift = height * ARC_LIFT,
): string {
  const [a, b, c, d] = arcCurve(count, segment, height, lift);
  return `M ${n(a.x)} ${n(a.y)} C ${n(b.x)} ${n(b.y)} ${n(c.x)} ${n(c.y)} ${n(d.x)} ${n(d.y)}`;
}

/** The point on a cubic at parameter `t` in [0, 1]. */
export function cubicAt([a, b, c, d]: Cubic, t: number): Point {
  const u = 1 - t;
  const w0 = u * u * u;
  const w1 = 3 * u * u * t;
  const w2 = 3 * u * t * t;
  const w3 = t * t * t;
  return {
    x: w0 * a.x + w1 * b.x + w2 * c.x + w3 * d.x,
    y: w0 * a.y + w1 * b.y + w2 * c.y + w3 * d.y,
  };
}

/** A sampled point on the curve and the length travelled to reach it. */
interface Sample extends Point {
  readonly length: number;
}

/** The curve as `SAMPLES` straight pieces: `SAMPLES + 1` points with their running length. */
function sampleCurve(curve: Cubic): Sample[] {
  const samples: Sample[] = [];
  let prev = curve[0];
  let length = 0;
  for (let i = 0; i <= SAMPLES; i++) {
    const p = cubicAt(curve, i / SAMPLES);
    length += Math.hypot(p.x - prev.x, p.y - prev.y);
    samples.push({ ...p, length });
    prev = p;
  }
  return samples;
}

/**
 * The first piece `[a, b]` whose end reaches `target` on `key`, and how far into it the target
 * lies (0–1). `key` must grow along the samples.
 */
function findPiece(
  samples: readonly Sample[],
  key: (s: Sample) => number,
  target: number,
): { a: Sample; b: Sample; f: number } {
  let a = samples[0] ?? { x: 0, y: 0, length: 0 };
  for (const b of samples) {
    if (key(b) >= target && b !== a) {
      const span = key(b) - key(a);
      return { a, b, f: span > 0 ? (target - key(a)) / span : 0 };
    }
    a = b;
  }
  return { a, b: a, f: 0 };
}

const lerp = (a: number, b: number, f: number) => a + f * (b - a);

/** The point at `percent` of the curve's length, as `offset-distance` places it. */
export function pointAtDistance(curve: Cubic, percent: number): Point {
  const samples = sampleCurve(curve);
  const total = samples.at(-1)?.length ?? 0;
  const target = (Math.min(Math.max(percent, 0), 100) / 100) * total;
  const { a, b, f } = findPiece(samples, (s) => s.length, target);
  return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f) };
}

/**
 * Each option's stop along the arc, as a percentage of its length: the distance at which the
 * curve passes over that segment's centre. The first is 0 and the last 100.
 */
export function stopDistances(
  count: number,
  segment: number,
  height: number,
  lift = height * ARC_LIFT,
): number[] {
  if (count <= 1) return [0];
  const samples = sampleCurve(arcCurve(count, segment, height, lift));
  const total = samples.at(-1)?.length ?? 1;
  return Array.from({ length: count }, (_, k) => {
    if (k === 0) return 0;
    if (k === count - 1) return 100;
    // x grows with t along this arc, so find the piece that crosses the segment's centre.
    const { a, b, f } = findPiece(samples, (s) => s.x, segment * (k + 0.5));
    return (lerp(a.length, b.length, f) / total) * 100;
  });
}
