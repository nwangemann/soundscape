import type { Player } from './player.ts';
import { formatClock } from './timeline.ts';
import { usePlayer } from './usePlayer.ts';

interface PracticeBarProps {
  readonly player: Player;
  /** Seconds the timeline spans (the recording, or the last chord if that ends later). */
  readonly length: number;
}

/**
 * The practice controls under the player: a Play/Pause button, the clock, and while a loop is set
 * what it repeats ("Looping A (2), 0:16–0:33", read out politely) with a button to clear it. Later
 * steps add speed, click and chord backing here; they all drive the same `<audio>` element.
 */
export function PracticeBar({ player, length }: PracticeBarProps) {
  const { time, playing, loop } = usePlayer(player);
  return (
    <div className="practice-bar" role="group" aria-label="Practice">
      <button type="button" className="practice-play" onClick={() => player.toggle()}>
        {playing ? 'Pause' : 'Play'}
      </button>
      <p className="practice-clock">
        {formatClock(time)} / {formatClock(length)}
      </p>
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
