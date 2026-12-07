/**
 * A dot grid behind the page: three tiled dot layers drifting at different speeds for depth, a
 * brighter copy shown through a diagonal stripe that sweeps across, and a soft colour glow. All
 * of it is CSS (`.backdrop-dots` in `index.css`); the three elements carry no content.
 */
export function DotGrid() {
  return (
    <div className="backdrop backdrop-dots" aria-hidden="true">
      <div className="backdrop-dots-field" />
      <div className="backdrop-dots-sweep" />
      <div className="backdrop-dots-glow" />
    </div>
  );
}
