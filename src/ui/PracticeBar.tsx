import {
  SPEED_MAX,
  SPEED_MIN,
  SPEED_STEP,
  sliderSpeed,
  speedPercent,
  type Player,
} from './player.ts';
import type { PracticeAudio } from './practice/engine.ts';
import { mixGains } from './practice/schedule.ts';
import { formatClock } from './timeline.ts';
import { usePlayer, usePracticeAudio } from './usePlayer.ts';

interface PracticeBarProps {
  readonly player: Player;
  readonly practice: PracticeAudio;
  /** Whether the analysis found beats to click on. */
  readonly hasBeats: boolean;
  /** Whether there are chords (other than "no chord") to play. */
  readonly hasChords: boolean;
  /** Seconds the timeline spans (the recording, or the last chord if that ends later). */
  readonly length: number;
}

/**
 * The practice controls under the player: a Play/Pause button, the clock (with the speed when it is
 * not 100%), a Speed slider with a reset, and while a loop is set what it repeats ("Looping A (2),
 * 0:16–0:33", read out politely) with a button to clear it; a Click toggle (a click on every beat,
 * higher on the downbeats, off by default and unavailable without beats) with its volume and a
 * Count-in toggle (one bar of clicks before Play, off by default, not stored; Play reads Pause while
 * it counts, and pressing it cancels); a Chords
 * toggle (the corrected chords struck on the beats by a simple synth voice, off by default) with a
 * Song ↔ Chords balance, whose gains the bar carries as `data-song-gain` and `data-chord-gain`.
 * They all drive the same `<audio>` element.
 */
export function PracticeBar({ player, practice, hasBeats, hasChords, length }: PracticeBarProps) {
  const { time, playing, rate, loop } = usePlayer(player);
  const { click, clickVolume, chords, balance, countIn, countingIn } = usePracticeAudio(practice);
  const gains = mixGains(balance, chords);
  const speed = speedPercent(rate);
  return (
    <div
      className="practice-bar"
      role="group"
      aria-label="Practice"
      data-song-gain={gains.song}
      data-chord-gain={gains.chords}
    >
      <button type="button" className="practice-play" onClick={() => practice.toggle()}>
        {playing || countingIn ? 'Pause' : 'Play'}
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
        <button
          type="button"
          aria-pressed={countIn}
          disabled={!hasBeats}
          title={hasBeats ? 'One bar of clicks before Play' : 'No beats were found to count in'}
          onClick={() => practice.setCountIn(!countIn)}
        >
          Count-in
        </button>
      </div>
      <div className="practice-chords">
        <button
          type="button"
          aria-pressed={chords}
          disabled={!hasChords}
          title={hasChords ? undefined : 'No chords were found to play'}
          onClick={() => practice.setChords(!chords)}
        >
          Chords
        </button>
        <span aria-hidden="true">Song</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={balance}
          aria-label="Song and chords balance"
          aria-valuetext={
            balance === 0 ? 'song only' : balance === 100 ? 'chords only' : `${balance}% chords`
          }
          disabled={!chords}
          onChange={(event) => practice.setBalance(Number(event.currentTarget.value))}
        />
        <span aria-hidden="true">Chords</span>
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
