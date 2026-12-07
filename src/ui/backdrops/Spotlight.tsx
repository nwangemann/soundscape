import { useEffect, useRef } from 'react';

/** After this long without a mouse or pen moving, the light goes back to its idle orbit. */
const IDLE_AFTER_MS = 5000;

/** The class that runs the idle orbit in CSS. */
const IDLE = 'backdrop-spot-idle';

/**
 * A light that follows the pointer over a dark grid and uncovers a brighter, coloured grid
 * inside its beam. The pointer only writes two percentages (`--spot-x`, `--spot-y`); CSS
 * registers them with `@property`, so it eases them, and draws everything else (`.backdrop-spot`
 * in `index.css`). With no mouse or pen moving, on touch and when the pointer leaves the window,
 * the light orbits on its own; under reduced motion it rests at the centre and follows without
 * easing.
 */
export function Spotlight() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const idle = () => {
      if (!still) el.classList.add(IDLE);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      el.classList.remove(IDLE);
      el.style.setProperty('--spot-x', `${(event.clientX / window.innerWidth) * 100}%`);
      el.style.setProperty('--spot-y', `${(event.clientY / window.innerHeight) * 100}%`);
      clearTimeout(timer);
      timer = setTimeout(idle, IDLE_AFTER_MS);
    };
    const onLeave = (event: PointerEvent) => {
      if (event.relatedTarget) return;
      clearTimeout(timer);
      idle();
    };
    idle();
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerout', onLeave, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerout', onLeave);
    };
  }, []);
  return (
    <div className="backdrop backdrop-spot" aria-hidden="true" ref={root}>
      <div className="backdrop-spot-grid" />
      <div className="backdrop-spot-reveal" />
      <div className="backdrop-spot-beam" />
      <div className="backdrop-spot-vignette" />
    </div>
  );
}
