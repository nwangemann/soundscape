import { useId, type CSSProperties } from 'react';
import { arcPath, stopDistances } from './segmented.ts';

interface SegmentedControlProps<T extends string | number> {
  /** The group's visible name, read out for every option. */
  readonly label: string;
  readonly options: readonly T[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  /** Width of one segment in pixels. */
  readonly segment?: number;
  /** Height of the control in pixels. */
  readonly height?: number;
}

/**
 * A one-of-few choice as a row of segments. Each segment is a real radio input with its label,
 * so arrow keys and the focus ring are the browser's own. A glowing thumb travels along a shallow
 * arc to the checked option, and a blurred tail follows it, arriving later: a comet. The arc and
 * each option's stop along it are computed here (see `segmented.ts`) and handed to CSS as custom
 * properties. Under reduced motion the thumb takes a straight line, quickly; without
 * `offset-path` it is placed by `translateX`.
 */
export function SegmentedControl<T extends string | number>({
  label,
  options,
  value,
  onChange,
  segment = 40,
  height = 30,
}: SegmentedControlProps<T>) {
  const name = useId();
  const labelId = `${name}-label`;
  const count = options.length;
  const index = Math.max(0, options.indexOf(value));
  const arc = stopDistances(count, segment, height);
  const line = stopDistances(count, segment, height, 0);
  const style = {
    '--segment': `${String(segment)}px`,
    '--height': `${String(height)}px`,
    '--arc': `path('${arcPath(count, segment, height)}')`,
    '--line': `path('${arcPath(count, segment, height, 0)}')`,
    '--d': `${String(arc[index])}%`,
    '--d-line': `${String(line[index])}%`,
    '--x': `${String(index * segment)}px`,
  } as CSSProperties;
  return (
    <div className="segmented-field">
      <span id={labelId}>{label}</span>
      <div className="segmented" role="radiogroup" aria-labelledby={labelId} style={style}>
        <span className="segmented-tail" aria-hidden="true" />
        <span className="segmented-thumb" aria-hidden="true" />
        {options.map((option) => (
          <label key={option} className="segmented-option">
            <input
              type="radio"
              name={name}
              value={option}
              checked={option === value}
              onChange={() => onChange(option)}
            />
            <span>{option}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
