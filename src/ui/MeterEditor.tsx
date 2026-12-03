import { useState } from 'react';

interface MeterEditorProps {
  /** Beats in a bar as it stands now (corrected or detected). */
  readonly beatsPerBar: number;
  /** Whether the listener has set the bars or rescaled the beat. */
  readonly userSet: boolean;
  /** Set the beats in a bar, keeping where the first bar starts. */
  readonly onApply: (beatsPerBar: number) => void;
  /** Halve or double the beat. */
  readonly onRescale: (scale: 'half' | 'double') => void;
  /** Put the detected beats and bars back. */
  readonly onReset: () => void;
  readonly onClose: () => void;
}

/** The meters the editor offers. */
const METERS = [2, 3, 4, 6] as const;

/**
 * A small form under the header to fix the bars: beats in a bar, and buttons that halve or double
 * the beat when the tracker locked onto twice or half the felt pulse. Bar lines and the chord
 * chart follow at once. Escape closes it.
 */
export function MeterEditor({
  beatsPerBar,
  userSet,
  onApply,
  onRescale,
  onReset,
  onClose,
}: MeterEditorProps) {
  const [meter, setMeter] = useState(beatsPerBar);
  const offered: number[] = [...METERS];
  if (!offered.includes(beatsPerBar)) offered.push(beatsPerBar);
  return (
    <form
      className="key-editor meter-editor"
      aria-label="Edit meter"
      onSubmit={(event) => {
        event.preventDefault();
        onApply(meter);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <fieldset>
        <legend>Bars</legend>
        <label>
          Beats per bar
          <select value={meter} onChange={(event) => setMeter(Number(event.target.value))}>
            {offered.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => onRescale('half')}>
          Half-time
        </button>
        <button type="button" onClick={() => onRescale('double')}>
          Double-time
        </button>
      </fieldset>
      <div className="key-editor-actions">
        <button type="submit">Apply</button>
        <button type="button" disabled={!userSet} onClick={onReset}>
          Reset to detected
        </button>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </form>
  );
}
