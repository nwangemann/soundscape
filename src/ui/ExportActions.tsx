import type { Analysis } from '@/core/analysis.ts';
import { chordsToMidi } from '@/core/midi.ts';
import { exportFileName } from './chart.ts';

interface ExportActionsProps {
  readonly fileName: string;
  /** The analysis as the listener corrected it. */
  readonly analysis: Analysis;
}

/**
 * Export the (corrected) chords: print the chord chart, or save them as a MIDI file of block
 * chords on the beats. Both are made on the device: printing uses the browser's own dialog
 * (which also saves as PDF), and the MIDI file is a local download from a `blob:` URL.
 */
export function ExportActions({ fileName, analysis }: ExportActionsProps) {
  const chords = analysis.chords ?? [];
  function downloadMidi() {
    const bytes = chordsToMidi(chords, analysis.beats, analysis.tempo, `${fileName} chords`);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/midi' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = exportFileName(fileName, 'chords.mid');
    link.click();
    // Give the browser a moment to start the download before releasing the URL.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className="export-actions" role="group" aria-label="Export">
      <button type="button" disabled={chords.length === 0} onClick={() => window.print()}>
        Print chord chart
      </button>
      <button type="button" disabled={chords.length === 0} onClick={downloadMidi}>
        Download chords as MIDI
      </button>
    </div>
  );
}
