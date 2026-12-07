import type { BackdropId } from './choice.ts';
import { DotGrid } from './DotGrid.tsx';
import { Ripple } from './Ripple.tsx';
import { Ring } from './Ring.tsx';
import { Spotlight } from './Spotlight.tsx';
import { WaveformBackdrop } from './WaveformBackdrop.tsx';

/**
 * The chosen page background: one fixed layer behind everything, decoration only. Off draws
 * nothing.
 */
export function Backdrop({
  choice,
  envelope,
}: {
  readonly choice: BackdropId;
  readonly envelope: Float32Array | undefined;
}) {
  switch (choice) {
    case 'waveform':
      return <WaveformBackdrop envelope={envelope} />;
    case 'dots':
      return <DotGrid />;
    case 'spotlight':
      return <Spotlight />;
    case 'ring':
      return <Ring />;
    case 'ripple':
      return <Ripple />;
    case 'off':
      return null;
  }
}
