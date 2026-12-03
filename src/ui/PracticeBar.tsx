import type { Player } from './player.ts';
import { formatClock } from './timeline.ts';
import { usePlayer } from './usePlayer.ts';

interface PracticeBarProps {
  readonly player: Player;
  /** Seconds the timeline spans (the recording, or the last chord if that ends later). */
  readonly length: number;
}

/**
 * The practice controls under the player: a Play/Pause button and the clock. Later steps add the
 * loop, speed, click and chord backing here; they all drive the same `<audio>` element.
 */
export function PracticeBar({ player, length }: PracticeBarProps) {
  const { time, playing } = usePlayer(player);
  return (
    <div className="practice-bar" role="group" aria-label="Practice">
      <button type="button" className="practice-play" onClick={() => player.toggle()}>
        {playing ? 'Pause' : 'Play'}
      </button>
      <p className="practice-clock">
        {formatClock(time)} / {formatClock(length)}
      </p>
    </div>
  );
}
