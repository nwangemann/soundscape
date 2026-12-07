import { backdropLabel, nextBackdrop, type BackdropId } from './choice.ts';

/**
 * One button, fixed bottom-right, that moves to the next background. Its visible label is the
 * current state, so it needs no live region.
 */
export function BackdropPicker({
  choice,
  onChange,
}: {
  readonly choice: BackdropId;
  readonly onChange: (next: BackdropId) => void;
}) {
  return (
    <button
      type="button"
      className="backdrop-picker"
      onClick={() => onChange(nextBackdrop(choice))}
    >
      Background: {backdropLabel(choice)}
    </button>
  );
}
