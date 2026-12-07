import { useEffect, useRef } from 'react';

/** A press makes a burst this wide; a drag leaves smaller ones. */
const PRESS_SIZE = 460;
const WAKE_SIZE = 230;
/** A drag adds a wake burst each time the pointer has moved this far. */
const WAKE_SPACING = 72;
/** At most this many bursts at once; a new one removes the oldest. */
const MAX_ALIVE = 12;
/** The third ring starts 0.27 s in and lasts 1.5 s; the burst goes once it has ended. */
const BURST_MS = 1800;

/**
 * Presses and drags on bare background (not on a panel or a control) leave a wake; a press on
 * anything else, a slider say, makes one burst, so scrubbing does not trail rings.
 */
const NOT_BARE =
  'a, button, input, select, textarea, label, summary, audio, [role], .intro, .sample, .dropzone, ' +
  '.results-header, .timeline, .circle, .explanations, .site-footer';

/**
 * Water behind the page: a deep gradient, two drifting caustic layers and a sheen, all CSS
 * (`.backdrop-water` in `index.css`). Any press on the page sends out three rings from the
 * pointer, drawn here behind the panels. Bursts are plain DOM nodes added and removed outside
 * React state. Under reduced motion the water is still and no rings spawn.
 */
export function Ripple() {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = layer.current;
    if (!host || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    let drag: { x: number; y: number } | undefined;

    const burst = (x: number, y: number, size: number) => {
      if (host.childElementCount >= MAX_ALIVE) host.firstElementChild?.remove();
      const ring = document.createElement('span');
      ring.className = 'backdrop-ripple';
      ring.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px`;
      host.append(ring);
      const timer = setTimeout(() => {
        ring.remove();
        timers.delete(timer);
      }, BURST_MS);
      timers.add(timer);
    };
    const onDown = (event: PointerEvent) => {
      burst(event.clientX, event.clientY, PRESS_SIZE);
      const bare = !(event.target instanceof Element) || !event.target.closest(NOT_BARE);
      drag =
        bare && event.pointerType !== 'touch' ? { x: event.clientX, y: event.clientY } : undefined;
    };
    const onMove = (event: PointerEvent) => {
      if (!drag) return;
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < WAKE_SPACING) return;
      drag = { x: event.clientX, y: event.clientY };
      burst(drag.x, drag.y, WAKE_SIZE);
    };
    const onUp = () => {
      drag = undefined;
    };
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onUp, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      for (const timer of timers) clearTimeout(timer);
      host.replaceChildren();
    };
  }, []);
  return (
    <div className="backdrop backdrop-water" aria-hidden="true">
      <div className="backdrop-water-caustics" />
      <div className="backdrop-water-sheen" />
      <div className="backdrop-water-ripples" ref={layer} />
    </div>
  );
}
