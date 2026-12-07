import { useEffect, useRef } from 'react';
import { barHue, waveformBars } from '../waveform.ts';

/** Width of one bar and its gap, in CSS pixels. */
const BAR_PITCH = 7;
/** The two palettes the background fades between: violet to amber, and teal to pink. */
const PALETTES = [255, 170] as const;

/** The glow is a blurred copy, so it is drawn at a quarter of the size. */
const GLOW_SCALE = 0.25;

/**
 * Draw the bars as plain rectangles. The glow comes from CSS blur over a second, small copy:
 * hundreds of canvas shadows on a full-screen canvas can cost the browser its drawing context.
 */
function paint(canvas: HTMLCanvasElement, envelope: Float32Array, hueFrom: number, scale: number) {
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) return;
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.clearRect(0, 0, width, height);
  const bars = waveformBars(envelope, width / BAR_PITCH);
  const pitch = width / bars.length;
  const middle = height / 2;
  const reach = height * 0.36;
  bars.forEach((level, b) => {
    context.fillStyle = `hsl(${barHue(hueFrom, b / bars.length)} 92% 62%)`;
    context.fillRect(
      b * pitch + pitch * 0.22,
      middle - level * reach,
      pitch * 0.56,
      level * reach * 2,
    );
  });
}

/**
 * The analysed file's loudness outline as a glowing picture behind the page: decoration, hidden
 * from assistive technology and from print. It is painted once per file and window size, and blurred by CSS for the glow; the
 * slow "breathing" and the colour drift are CSS animations of scale and opacity over the finished
 * picture, and stop when the system asks for reduced motion.
 */
export function WaveformBackdrop({ envelope }: { readonly envelope: Float32Array | undefined }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!envelope || envelope.length === 0) return;
    const draw = () => {
      const sharp = Math.min(window.devicePixelRatio || 1, 2);
      for (const canvas of root.current?.querySelectorAll('canvas') ?? [])
        paint(
          canvas,
          envelope,
          Number(canvas.dataset['hue']),
          canvas.className === 'backdrop-glow' ? GLOW_SCALE : sharp,
        );
    };
    draw();
    window.addEventListener('resize', draw);
    return () => window.removeEventListener('resize', draw);
  }, [envelope]);
  if (!envelope || envelope.length === 0) return null;
  return (
    <div className="backdrop" aria-hidden="true" ref={root}>
      <div className="backdrop-breath">
        {PALETTES.map((hue) => (
          <div key={hue} className="backdrop-layer">
            <canvas className="backdrop-glow" data-hue={hue} />
            <canvas className="backdrop-bars" data-hue={hue} />
          </div>
        ))}
      </div>
    </div>
  );
}
