# Changelog

## Unreleased

- Roman numerals and cadences (`harmony.ts`): each chord named in its detected key with its function (diatonic, secondary dominant, borrowed, chromatic); authentic, plagal and deceptive cadences. Numeral accuracy and cadence F-measure in the evaluation. Synthetic set: numerals 91.7%, cadence F 97.5%.
- Chord detection: beat-synchronous chroma, 24 major/minor triad templates plus no-chord, Viterbi smoothing (`chords.ts`), reported by `analyze()`. Synthetic set: MajMin 98.2%, root 98.2%.
- Project scaffold: Vite, React, strict TypeScript, oxlint, Prettier, Vitest, Playwright, commit hooks and docs.
- Pitch helpers in `src/core/pitch.ts`: MIDI ↔ frequency, pitch classes and note-name parsing.
- Theory core: modes and keys (`mode.ts`), chord qualities with Harte labels (`chord.ts`), Roman numerals including secondary chords (`roman.ts`).
- Tempo and beat tracking: spectral-flux onsets, autocorrelation tempo with a 120 BPM prior, Ellis dynamic-programming beats, tempo fitted from the beats. Beat F-measure in the evaluation; pieces without an audible beat are not scored for tempo. Synthetic set: tempo within 4% on 11 of 12, beat F 97.2%.
- Test set: arpeggios accent the beat, as a player would.
- Key detection: chromagram (own FFT, downsampling), Krumhansl–Kessler profiles, Viterbi key tracking for modulations, third test for the mode. Synthetic set: key exact 92.2%, close 99.6%.
- Evaluation harness: `npm run eval` scores key (MIREX), chords (MajMin recall, root) and tempo on the test set, with oracle and constant baselines (`src/eval`, `scripts/eval.ts`).
- Synthetic test set: 16 progressions as data, rendered to WAV with exact ground truth by `npm run testset` (`src/testset`).
