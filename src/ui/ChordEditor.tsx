import { useRef, useState } from 'react';
import type { Chord } from '@/core/chord.ts';
import {
  chordFromEditor,
  EDITOR_QUALITIES,
  editorValue,
  type EditorQuality,
} from './corrections.ts';
import { chordLabelKey, chordName, formatClock, type ChordBlock } from './timeline.ts';

interface ChordEditorProps {
  readonly block: ChordBlock;
  /** The chord as it stands now (corrected or detected). */
  readonly chord: Chord | null;
  /** Whether roots are spelled with flats in the key here. */
  readonly flats: boolean;
  readonly onApply: (chord: Chord | null) => void;
  readonly onReset: () => void;
  /** Start a bar at this chord; absent when there are no beats to place bars on. */
  readonly onBarStart?: (() => void) | undefined;
  readonly onClose: () => void;
}

const ROOTS = Array.from({ length: 12 }, (_, root) => root);

/**
 * A small form under the timeline for the selected chord: pick a root and a quality and apply,
 * or put the detected chord back, or start a bar at this chord. Escape closes it. Give it a `key` per selected chord so its
 * fields start from that chord.
 */
export function ChordEditor({
  block,
  chord,
  flats,
  onApply,
  onReset,
  onBarStart,
  onClose,
}: ChordEditorProps) {
  const start = editorValue(chord);
  const [root, setRoot] = useState(start.root);
  const [quality, setQuality] = useState<EditorQuality>(start.quality);
  // When the chord changes from outside (undo, reset), start the fields from it again. Done while
  // rendering rather than by remounting, so keyboard focus stays where it was.
  const [shown, setShown] = useState(chord);
  const qualityField = useRef<HTMLSelectElement>(null);
  if (chordLabelKey(shown) !== chordLabelKey(chord)) {
    setShown(chord);
    setRoot(start.root);
    setQuality(start.quality);
  }

  return (
    <form
      className="chord-editor"
      aria-label={`Edit chord at ${formatClock(block.start)}`}
      onSubmit={(event) => {
        event.preventDefault();
        onApply(chordFromEditor(root, quality));
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <label>
        Root
        <select
          value={root}
          disabled={quality === 'none'}
          onChange={(event) => setRoot(Number(event.target.value))}
        >
          {ROOTS.map((r) => (
            <option key={r} value={r}>
              {chordName({ root: r, quality: 'maj' }, flats)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Quality
        <select
          ref={qualityField}
          value={quality}
          onChange={(event) => setQuality(event.target.value as EditorQuality)}
        >
          {EDITOR_QUALITIES.map((q) => (
            <option key={q.value} value={q.value}>
              {q.label}
            </option>
          ))}
        </select>
      </label>
      <button type="submit">Apply</button>
      <button
        type="button"
        disabled={!block.userSet}
        onClick={() => {
          onReset();
          // The button is disabled once the chord is back as detected; keep focus in the form.
          qualityField.current?.focus();
        }}
      >
        Reset to detected
      </button>
      {onBarStart && (
        <button type="button" onClick={onBarStart}>
          A bar starts here
        </button>
      )}
      <button type="button" onClick={onClose}>
        Close
      </button>
    </form>
  );
}
