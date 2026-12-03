import {
  SPEED_MAX,
  SPEED_MIN,
  SPEED_STEP,
  sliderSpeed,
  speedPercent,
  type Player,
} from './player.ts';
import type { PracticeAudio } from './practice/engine.ts';
import { formatClock } from './timeline.ts';
import { usePlayer, usePracticeAudio } from './usePlayer.ts';

interface PracticeBarProps {
  readonly player: Player;
  readonly practice: PracticeAudio;
  /** Whether the analysis found beats to click on. */
  readonly hasBeats: boolean;
  /** Seconds the timeline spans (the recording, or the last chord if that ends later). */
  readonly length: number;
}

/**
 * The practice controls under the player: a Play/Pause button, the clock (with the speed when it is
 * not 100%), a Speed slider with a reset, and while a loop is set what it repeats ("Looping A (2),
 * 0:16–0:33", read out politely) with a button to clear it; a Click toggle (a click on every beat,
 * higher on the downbeats, off by default and unavailable without beats) with its volume. They all
 * drive the same `<audio>` element.
 */
export function PracticeBar({ player, practice, hasBeats, length }: PracticeBarProps) {
  const { time, playing, rate, loop } = usePlayer(player);
  const { click, clickVolume } = usePracticeAudio(practice);
  const speed = speedPercent(rate);
  return (
    <div className="practice-bar" role="group" aria-label="Practice">
      <button type="button" className="practice-play" onClick={() => player.toggle()}>
        {playing ? 'Pause' : 'Play'}
      </button>
      <p className="practice-clock">
        {formatClock(time)} / {formatClock(length)}
        {speed !== 100 && ` · ${speed}%`}
      </p>
      <div className="practice-speed">
        <label htmlFor="practice-speed">Speed</label>
        <input
          id="practice-speed"
          type="range"
          min={SPEED_MIN}
          max={SPEED_MAX}
          step={SPEED_STEP}
          value={sliderSpeed(rate)}
          aria-valuetext={`${speed}%`}
          onChange={(event) => player.setRate(Number(event.currentTarget.value) / 100)}
        />
        <output htmlFor="practice-speed">{speed}%</output>
        <button type="button" disabled={speed === 100} onClick={() => player.setRate(1)}>
          100%
        </button>
      </div>
      <div className="practice-click">
        <button
          type="button"
          aria-pressed={click}
          disabled={!hasBeats}
          title={hasBeats ? undefined : 'No beats were found to click on'}
          onClick={() => practice.setClick(!click)}
        >
          Click
        </button>
        <label htmlFor="practice-click-volume">Click volume</label>
        <input
          id="practice-click-volume"
          type="range"
          min={0}
          max={100}
          step={5}
          value={Math.round(clickVolume * 100)}
          aria-valuetext={`${Math.round(clickVolume * 100)}%`}
          disabled={!hasBeats}
          onChange={(event) => practice.setClickVolume(Number(event.currentTarget.value) / 100)}
        />
      </div>
      <p className="practice-loop" aria-live="polite">
        {loop ? `Looping ${loop.label}, ${formatClock(loop.start)}–${formatClock(loop.end)}` : ''}
      </p>
      {loop && (
        <button
          type="button"
          className="practice-clear-loop"
          onClick={() => player.setLoop(undefined)}
        >
          Clear loop
        </button>
      )}
    </div>
  );
}
