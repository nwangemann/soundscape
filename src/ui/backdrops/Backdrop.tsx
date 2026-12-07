import type { BackdropId } from './choice.ts';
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
    case 'off':
      return null;
  }
}
