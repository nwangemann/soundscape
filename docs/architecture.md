# Architecture

## Layers

- `src/core`: pure TypeScript. Pitch maths, signal features, key, chord and beat detection, theory rules. No React and no DOM, so everything here runs and is unit-tested in Node, and the evaluation scripts call the same code the app does.
- `src/worker` (from milestone 1): runs `src/core` on decoded audio in a Web Worker, so the interface stays responsive during analysis.
- `src/ui` (from milestone 1): upload, progress and the results page.
- `scripts` (from the spike): Node scripts that render the test set to audio and measure accuracy against its ground truth.

## Core modules

- `pitch.ts`: MIDI note ↔ frequency in equal temperament (A4 = 440 Hz by default), pitch class of a note or frequency, and pitch-class names. The synth uses it to render notes; chroma features use it to sort spectral energy into the twelve pitch classes.

## Testing

- Unit tests (`*.test.ts` next to the code) cover `src/core`.
- `e2e/smoke.spec.ts` builds the app, serves it with `vite preview` and checks it loads in Chromium.
