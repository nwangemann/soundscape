# Data sources

None yet. The app analyses the user's own files on their device and ships no third-party recordings.

The accuracy test set is generated in this repository: chord progressions written as data in `src/testset/pieces.ts` and rendered to audio by our own additive synth (`npm run testset`), so the ground truth (key, chords, beats, tempo) is exact and nothing is downloaded. See [architecture](architecture.md#test-set). Any later recordings or sound samples will be public domain or CC-licensed, listed here and in `THIRD_PARTY_NOTICES.md`.
