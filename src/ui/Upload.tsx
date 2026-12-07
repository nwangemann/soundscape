import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { firstFile } from './files.ts';
import { SAMPLE } from './sample.ts';

const REPOSITORY_URL = 'https://github.com/nwangemann/soundscape';

interface UploadProps {
  /** Called with the first file the listener drops or picks. */
  readonly onFile: (file: File) => void;
  /** While true, new files are refused (an analysis is running). */
  readonly busy: boolean;
  /** Called when the listener asks to try the bundled sample recording. */
  readonly onSample: () => void;
  /** Shown inside the drop area, under the prompt: progress, errors, the result. */
  readonly children?: ReactNode;
}

/**
 * The whole page is a drop target, so a file dropped beside the box is analysed instead of the
 * browser opening it and leaving the app. The box is a label for a file input, so it also opens
 * the file picker and works from the keyboard.
 */
export function Upload({ onFile, busy, onSample, children }: UploadProps) {
  // dragenter and dragleave fire for every child the pointer crosses; count them to know when
  // the drag has really left the page.
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);

  function onDragEnter(event: DragEvent) {
    event.preventDefault();
    depth.current += 1;
    setDragging(true);
  }
  function onDragLeave(event: DragEvent) {
    event.preventDefault();
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setDragging(false);
  }
  function onDragOver(event: DragEvent) {
    // Without this the browser refuses the drop.
    event.preventDefault();
    event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
  }
  function onDrop(event: DragEvent) {
    event.preventDefault();
    depth.current = 0;
    setDragging(false);
    const file = firstFile(event.dataTransfer.files);
    if (file && !busy) onFile(file);
  }

  return (
    <main
      className="shell"
      data-dragging={dragging || undefined}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <header className="intro">
        <h1>soundscape</h1>
        <p>
          The music theory of your recording. The file is analysed on this device and never
          uploaded.
        </p>
      </header>
      <label className="dropzone" aria-disabled={busy || undefined}>
        <input
          className="visually-hidden"
          type="file"
          accept="audio/*,.flac,.opus,.m4a,.aiff,.aif,.caf,.mid,.midi,.musicxml,.mxl,.xml"
          aria-label="Audio or score file"
          disabled={busy}
          onChange={(event) => {
            const file = firstFile(event.currentTarget.files);
            // Clear the input so picking the same file again still fires a change.
            event.currentTarget.value = '';
            if (file) onFile(file);
          }}
        />
        <span className="dropzone-prompt">
          {dragging ? 'Drop to analyse' : 'Drop an audio file here, or click to choose one'}
        </span>
        <span className="dropzone-hint">WAV, MP3, M4A, FLAC, OGG, MIDI or MusicXML</span>
      </label>
      <div className="sample">
        <button type="button" disabled={busy} onClick={onSample}>
          Try a sample
        </button>
        <small>
          {SAMPLE.title}: {SAMPLE.credit},{' '}
          <a href={SAMPLE.sourceUrl} target="_blank" rel="noreferrer">
            source
          </a>
          ,{' '}
          <a href={SAMPLE.licenceUrl} target="_blank" rel="noreferrer">
            {SAMPLE.licence}
          </a>
        </small>
      </div>
      <div className="upload-status">{children}</div>
      <footer className="site-footer">
        <small>
          Open source under the MIT licence ·{' '}
          <a href={REPOSITORY_URL} target="_blank" rel="noreferrer">
            Source on GitHub
          </a>
        </small>
      </footer>
    </main>
  );
}
