# Data sources

The app analyses the user's own files on their device and ships no third-party recordings.

## Synthetic test set

Generated in this repository: chord progressions written as data in `src/testset/pieces.ts` and rendered to audio by our own additive synth (`npm run testset`), so the ground truth (key, chords, beats, tempo) is exact and nothing is downloaded. See [architecture](architecture.md#test-set).

## GuitarSet (evaluation only)

- **What:** 360 excerpts of solo acoustic guitar with expert-verified annotations of chords, key, beats and tempo. The evaluation uses the 180 accompaniment takes.
- **Source:** Q. Xi, R. Bittner, J. Pauwels, X. Ye, J. P. Bello, "GuitarSet: A Dataset for Guitar Transcription", ISMIR 2018. Zenodo record [10.5281/zenodo.3371780](https://doi.org/10.5281/zenodo.3371780).
- **Licence:** CC BY 4.0.
- **Files used:** `annotation.zip` (39 MB) and `audio_mono-mic.zip` (657 MB), unzipped into `realset/guitarset/annotation/` and `realset/guitarset/audio/`. The folder is git-ignored: nothing from GuitarSet is committed or bundled with the app.
- **Use:** `npm run import:guitarset` writes ground truth to `realset/guitarset/truth/`; `npm run eval -- --set realset/guitarset` scores it. Results are in [ADR 0007](adr/0007-first-real-recordings-guitarset.md).

Any later recordings or sound samples will be public domain or CC-licensed and listed here. Anything bundled with the app also goes in `THIRD_PARTY_NOTICES.md`.
