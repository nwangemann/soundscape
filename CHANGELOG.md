# Changelog

## Unreleased

- Project scaffold: Vite, React, strict TypeScript, oxlint, Prettier, Vitest, Playwright, commit hooks and docs.
- Pitch helpers in `src/core/pitch.ts`: MIDI ↔ frequency, pitch classes and note-name parsing.
- Theory core: modes and keys (`mode.ts`), chord qualities with Harte labels (`chord.ts`), Roman numerals including secondary chords (`roman.ts`).
- Key detection: chromagram (own FFT, downsampling), Krumhansl–Kessler profiles, Viterbi key tracking for modulations, third test for the mode. Synthetic set: key exact 92.2%, close 99.6%.
- Evaluation harness: `npm run eval` scores key (MIREX), chords (MajMin recall, root) and tempo on the test set, with oracle and constant baselines (`src/eval`, `scripts/eval.ts`).
- Synthetic test set: 16 progressions as data, rendered to WAV with exact ground truth by `npm run testset` (`src/testset`).
