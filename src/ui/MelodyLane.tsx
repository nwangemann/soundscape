import { useMemo, type MouseEvent } from 'react';
import type { KeyEstimate } from '@/core/analysis.ts';
import type { NoteEvent } from '@/core/notes.ts';
import { blockIndexAt, formatClock, layoutMelody } from './timeline.ts';

/** What the lane shows: progress, the melody line, or why there is none (ADR 0023). */
export type MelodyLaneState =
  | { readonly kind: 'working'; readonly fraction: number }
  | { readonly kind: 'notes'; readonly line: readonly NoteEvent[] }
  | { readonly kind: 'unavailable'; readonly message: string }
  | { readonly kind: 'error'; readonly message: string };

/** Said under the timeline whenever the lane is shown. */
export const MELODY_NOTE =
  'The melody lane (beta) shows the highest notes a machine-learning model hears, on this device. It works best on one instrument or a clear lead; full mixes with vocals can confuse it.';

interface MelodyLaneProps {
  readonly state: MelodyLaneState;
  /** The timeline's length in seconds; the lane shares its scale. */
  readonly length: number;
  readonly time: number;
  readonly keys?: readonly KeyEstimate[] | undefined;
  readonly onSeek: (seconds: number) => void;
}

function statusText(state: MelodyLaneState, notes: number): string | undefined {
  switch (state.kind) {
    case 'working':
      return `Finding the melody… ${Math.round(state.fraction * 100)}%`;
    case 'unavailable':
      return state.message;
    case 'error':
      return `The melody couldn't be detected: ${state.message}`;
    case 'notes':
      return notes ? undefined : 'No melody notes were found.';
  }
}

/**
 * The melody line under the chords, inside the timeline's track so it scrolls with it and the
 * playhead crosses it. Each note is a bar: across for its time, up for its pitch. The caption
 * names the note under the playhead; clicking the lane seeks there. While the model runs, or when
 * it can't, the caption says so instead.
 */
export function MelodyLane({ state, length, time, keys, onSeek }: MelodyLaneProps) {
  const line = state.kind === 'notes' ? state.line : undefined;
  const layout = useMemo(
    () => (line ? layoutMelody(line, length, keys) : undefined),
    [line, length, keys],
  );
  const notes = layout?.notes ?? [];
  const current = blockIndexAt(notes, time);
  const status = statusText(state, notes.length);

  function seekTo(event: MouseEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width > 0) onSeek(((event.clientX - box.left) / box.width) * length);
  }

  return (
    <div className="timeline-melody" role="group" aria-label="Melody (beta)">
      <p className="melody-caption">
        <span aria-hidden="true">Melody</span> <span className="melody-beta">beta</span>{' '}
        <span className="melody-status" data-kind={state.kind}>
          {status ?? notes[current]?.name ?? ''}
        </span>
      </p>
      {!status && (
        // Pointer users click a spot to seek; keyboard users seek with the chords and the player.
        <div className="melody-notes" onClick={seekTo}>
          <span className="visually-hidden">Melody line: {layout?.description}</span>
          {notes.map((note, index) => (
            <span
              key={note.start}
              className="melody-note"
              aria-hidden="true"
              data-current={index === current || undefined}
              title={`${note.name} at ${formatClock(note.start)}`}
              style={{
                left: `${(note.left * 100).toFixed(4)}%`,
                width: `${(note.width * 100).toFixed(4)}%`,
                top: `calc(${note.top.toFixed(4)} * (100% - 0.4rem))`,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
