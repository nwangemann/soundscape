/** Bars are never shorter than this share of the full height, so silence still draws a thin line. */
const FLOOR = 0.03;
/** Below 1, so quiet passages stay visible beside loud ones: the picture is for looks. */
const CURVE = 0.6;

/**
 * Bar heights (0 to 1) for drawing a loudness envelope as `count` bars: each bar takes the
 * loudest envelope value in its span, lifted by a curve. No more bars than envelope values.
 */
export function waveformBars(envelope: ArrayLike<number>, count: number): number[] {
  const bars = Math.max(0, Math.min(Math.floor(count), envelope.length));
  return Array.from({ length: bars }, (_, b) => {
    const from = Math.floor((b * envelope.length) / bars);
    const to = Math.max(from + 1, Math.floor(((b + 1) * envelope.length) / bars));
    let level = 0;
    for (let i = from; i < to; i++) level = Math.max(level, envelope[i]!);
    return Math.max(FLOOR, Math.min(1, level) ** CURVE);
  });
}

/** Hue in degrees of the bar at `position` (0 to 1 along the file) for a palette starting at `from`. */
export function barHue(from: number, position: number): number {
  return (from + position * 160) % 360;
}
