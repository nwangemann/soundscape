import type { CSSProperties } from 'react';

/** Eight cards, 45° apart. The CSS no-overlap factor (1.2071) is for eight; change both together. */
const PANELS = [0, 1, 2, 3, 4, 5, 6, 7] as const;

/**
 * Eight gradient panels standing on a circle, tilted a little toward the viewer and turning
 * slowly. Each panel is placed once (`rotateY(i × 45°) translateZ(r)`); only the ring turns.
 * The cards are small and spaced on a wide circle, so they orbit past the centred column of
 * text; behind results the panels cover all but the edges, so the ring needs no dimming. All of
 * it is CSS (`.backdrop-ring` in `index.css`).
 */
export function Ring() {
  return (
    <div className="backdrop backdrop-ring" aria-hidden="true">
      <div className="backdrop-ring-spin">
        {PANELS.map((i) => (
          <div key={i} className="backdrop-ring-panel" style={{ '--i': i } as CSSProperties} />
        ))}
      </div>
    </div>
  );
}
