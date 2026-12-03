import { useCallback, useMemo } from 'react';
import type { Analysis, ChordEstimate } from '@/core/analysis.ts';
import {
  PATH_LENGTH,
  RING_RADIUS,
  circleCaption,
  circleLayout,
  circleMoment,
  momentTime,
  nextStart,
  position,
  slotLabel,
  type CircleSlot,
  type Ring,
} from './circle.ts';
import type { Player, PlayerSnapshot } from './player.ts';
import { flatsAt } from './timeline.ts';
import { usePlayerSelect } from './usePlayer.ts';

interface CircleOfFifthsProps {
  readonly analysis: Analysis;
  readonly player: Player;
}

const NO_CHORDS: readonly ChordEstimate[] = [];
/** The timeline looks a hair ahead, as a seek lands just before the time asked for. */
const SEEK_SLACK = 0.005;
/** Ring bands in the SVG's 0–100 square: each slot's wedge spans its ring's radius ±7.5. */
const BAND = 7.5;

/** A point on the circle at `radius` and `degrees` clockwise from the top, as "x y". */
function point(radius: number, degrees: number) {
  const angle = (degrees * Math.PI) / 180;
  return `${(50 + radius * Math.sin(angle)).toFixed(2)} ${(50 - radius * Math.cos(angle)).toFixed(2)}`;
}

/** An annular wedge for circle index `index` on `ring`, 30° wide, as an SVG path. */
function wedge(index: number, ring: Ring): string {
  const middle = RING_RADIUS[ring] * 100;
  const [inner, outer] = [middle - BAND, middle + BAND];
  const [from, to] = [index * 30 - 15, index * 30 + 15];
  return [
    `M ${point(outer, from)}`,
    `A ${outer} ${outer} 0 0 1 ${point(outer, to)}`,
    `L ${point(inner, to)}`,
    `A ${inner} ${inner} 0 0 0 ${point(inner, from)}`,
    'Z',
  ].join(' ');
}

const at = (slot: CircleSlot) => position(slot.root, slot.ring);
const slotIndexInRing = (index: number) => index % 12;

/**
 * The circle of fifths (D7): fixed with C at the top, the key's six chords shaded, the chords
 * played as buttons that seek to their next time, and the last moves drawn as fading lines.
 */
export function CircleOfFifths({ analysis, player }: CircleOfFifthsProps) {
  const chords = analysis.chords ?? NO_CHORDS;
  const select = useCallback(
    (snapshot: PlayerSnapshot) => circleMoment(chords, snapshot.time + SEEK_SLACK),
    [chords],
  );
  const moment = usePlayerSelect(player, select);
  const time = momentTime(chords, moment);
  const layout = useMemo(() => circleLayout(analysis, time), [analysis, time]);
  const flats = flatsAt(analysis.keys, time);

  return (
    <section className="circle" aria-labelledby="circle-title">
      <h3 id="circle-title">Circle of fifths</h3>
      <div className="circle-face">
        <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          {(['outer', 'inner'] as const).map((ring) => (
            <circle
              key={ring}
              className="circle-ring"
              cx="50"
              cy="50"
              r={RING_RADIUS[ring] * 100}
              strokeWidth={BAND * 2}
            />
          ))}
          {layout.slots.map((slot, index) =>
            slot.diatonic ? (
              <path
                key={index}
                className="circle-diatonic"
                d={wedge(slotIndexInRing(index), slot.ring)}
              />
            ) : null,
          )}
          {layout.path.map((step) => {
            const from = layout.slots[step.from];
            const to = layout.slots[step.to];
            if (!from || !to) return null;
            return (
              <line
                key={`${step.age}`}
                className="circle-path"
                x1={at(from).x * 100}
                y1={at(from).y * 100}
                x2={at(to).x * 100}
                y2={at(to).y * 100}
                opacity={1 - step.age / PATH_LENGTH}
              />
            );
          })}
        </svg>
        <ul className="circle-slots" aria-label="Chords on the circle">
          {layout.slots.map((slot, index) => {
            const { x, y } = at(slot);
            const style = { left: `${x * 100}%`, top: `${y * 100}%` };
            const current = index === layout.current || undefined;
            return (
              <li
                key={index}
                className="circle-slot"
                data-ring={slot.ring}
                data-diatonic={slot.diatonic || undefined}
                style={style}
              >
                {slot.used ? (
                  <button
                    type="button"
                    aria-label={slotLabel(slot, time, flats)}
                    aria-current={current}
                    onClick={() => {
                      const target = nextStart(slot, player.getSnapshot().time + SEEK_SLACK);
                      if (target !== undefined) player.seek(target);
                    }}
                  >
                    {slot.name}
                  </button>
                ) : (
                  <span className="circle-unused">
                    <span aria-hidden="true">{slot.name}</span>
                    <span className="visually-hidden">
                      {slotLabel(slot, time, flats)}, not played
                    </span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <p className="circle-caption">{circleCaption(analysis, time)}</p>
    </section>
  );
}
