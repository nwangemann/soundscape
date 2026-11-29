# Changelog

## Unreleased

- Project scaffold: Vite, React, strict TypeScript, oxlint, Prettier, Vitest, Playwright, commit hooks and docs.
- Pitch helpers in `src/core/pitch.ts`: MIDI ↔ frequency, pitch classes and note-name parsing.
- Theory core: modes and keys (`mode.ts`), chord qualities with Harte labels (`chord.ts`), Roman numerals including secondary chords (`roman.ts`).
- Synthetic test set: 16 progressions as data, rendered to WAV with exact ground truth by `npm run testset` (`src/testset`).
