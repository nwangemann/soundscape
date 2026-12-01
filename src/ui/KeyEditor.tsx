import { useState } from 'react';
import type { KeyEstimate } from '@/core/analysis.ts';
import type { KeyChoice } from '@/core/correction.ts';
import { tonalityOf } from '@/core/harmony.ts';
import type { Mode } from '@/core/mode.ts';
import { noteName, usesFlats } from '@/core/spelling.ts';
import { formatClock } from './timeline.ts';

interface KeyEditorProps {
  /** The key segments as they stand now (corrected or detected). */
  readonly keys: readonly KeyEstimate[];
  /** Apply the listener's keys: one entry per segment whose key changed. */
  readonly onApply: (changes: readonly { index: number; key: KeyChoice }[]) => void;
  /** Put the detected keys back for every segment the listener set. */
  readonly onReset: () => void;
  readonly onClose: () => void;
}

const TONICS = Array.from({ length: 12 }, (_, tonic) => tonic);

/** The tonic as a key with it is written: Bb major, F# minor, Eb minor. */
function tonicName(tonic: number, mode: Mode): string {
  return noteName(tonic, usesFlats({ tonic, tonality: tonalityOf(mode) }));
}

/**
 * A small form under the header to set the key by hand: a tonic and a mode for each key segment
 * (one row for a piece in one key). Numerals, cadences and explanations follow at once. Escape
 * closes it.
 */
export function KeyEditor({ keys, onApply, onReset, onClose }: KeyEditorProps) {
  const [choices, setChoices] = useState<KeyChoice[]>(() =>
    keys.map((k) => ({ tonic: k.tonic, mode: k.mode })),
  );
  const set = (index: number, change: Partial<KeyChoice>) =>
    setChoices((all) => all.map((c, i) => (i === index ? { ...c, ...change } : c)));

  return (
    <form
      className="key-editor"
      aria-label="Edit key"
      onSubmit={(event) => {
        event.preventDefault();
        onApply(
          choices
            .map((key, index) => ({ index, key }))
            .filter(({ index, key }) => {
              const now = keys[index];
              return now && (now.tonic !== key.tonic || now.mode !== key.mode);
            }),
        );
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
      }}
    >
      {choices.map((choice, index) => {
        const segment = keys[index];
        const where = keys.length > 1 && segment ? ` from ${formatClock(segment.start)}` : '';
        const modes: Mode[] = ['major', 'minor'];
        if (!modes.includes(choice.mode)) modes.push(choice.mode);
        return (
          <fieldset key={segment?.start ?? index}>
            <legend>Key{where}</legend>
            <label>
              Tonic
              <select
                value={choice.tonic}
                onChange={(event) => set(index, { tonic: Number(event.target.value) })}
              >
                {TONICS.map((t) => (
                  <option key={t} value={t}>
                    {tonicName(t, choice.mode)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Mode
              <select
                value={choice.mode}
                onChange={(event) => set(index, { mode: event.target.value as Mode })}
              >
                {modes.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
        );
      })}
      <div className="key-editor-actions">
        <button type="submit">Apply</button>
        <button type="button" disabled={!keys.some((k) => k.userSet)} onClick={onReset}>
          Reset to detected
        </button>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </form>
  );
}
