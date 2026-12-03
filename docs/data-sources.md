# Data sources

The app analyses the user's own files on their device. The only recording it ships is one short GuitarSet take used as a sample (below).

## Synthetic test set

Generated in this repository: chord progressions written as data in `src/testset/pieces.ts` and rendered to audio by our own additive synth (`npm run testset`), so the ground truth (key, chords, beats, tempo) is exact and nothing is downloaded. See [architecture](architecture.md#test-set).

## GuitarSet (evaluation only)

- **What:** 360 excerpts of solo acoustic guitar with expert-verified annotations of chords, key, beats and tempo. The evaluation uses the 180 accompaniment takes for key, chords and tempo, and the 180 solo takes (their `note_midi` annotations) for the melody.
- **Source:** Q. Xi, R. Bittner, J. Pauwels, X. Ye, J. P. Bello, "GuitarSet: A Dataset for Guitar Transcription", ISMIR 2018. Zenodo record [10.5281/zenodo.3371780](https://doi.org/10.5281/zenodo.3371780).
- **Licence:** CC BY 4.0.
- **Files used:** `annotation.zip` (39 MB) and `audio_mono-mic.zip` (657 MB), unzipped into `realset/guitarset/annotation/` and `realset/guitarset/audio/`. The folder is git-ignored. One take, `01_Rock3-117-Bb_comp` (33 s), is bundled with the app as its sample recording, converted losslessly to FLAC in `public/samples/guitarset-rock-bb.flac` and credited in `THIRD_PARTY_NOTICES.md` and beside the button. It was chosen because the detector reads it correctly (Bb major, 117 BPM, 99% of chords), so the sample shows what the analysis does when it works; it is one of the 180 evaluation takes, not a held-out check.
- **Use:** `npm run import:guitarset` writes ground truth to `realset/guitarset/truth/`; `npm run eval -- --set realset/guitarset` scores it. Results are in [ADR 0007](adr/0007-first-real-recordings-guitarset.md).

## Free Music Archive mixes (evaluation only)

- **What:** five full-band mixes in different genres, chosen to test the detector beyond solo guitar: drums, bass, vocals and dense arrangements. Key, chords and tempo are labelled by ear in `labels/fma/`.
- **Source:** [Free Music Archive](https://freemusicarchive.org/). Each track's page was checked on 2026-11-30: licence CC BY 4.0, and marked as not AI-generated.
- **Licence:** CC BY 4.0, each credited below.
- **Files used:** one MP3 per track (37.3 MB in all), downloaded by `npm run import:fma -- --download` into the git-ignored `realset/fma/` and converted to WAV there. Only the track list and the hand labels are committed; no audio is committed or bundled with the app.
- **Use:** `npm run import:fma` writes ground truth for every labelled track to `realset/fma/truth/`; `npm run eval -- --set realset/fma` scores them. Tracks whose label file is still empty are skipped.

| Track                     | Artist         | Genre                | Length | Page                                                                                                                    |
| ------------------------- | -------------- | -------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------- |
| Sonzis FM                 | Pipe Choir     | indie rock           | 4:52   | [FMA](https://freemusicarchive.org/music/Pipe_Choir/Pipe_Choir/Sonzis_FM/)                                              |
| It Is What It Is          | Neil Fernandes | Americana            | 4:13   | [FMA](https://freemusicarchive.org/music/neil-fernandes/signed-and-sealed/it-is-what-it-is/)                            |
| Life Is A Fine Line       | Pierce Murphy  | jazz / soul, vocal   | 3:10   | [FMA](https://freemusicarchive.org/music/Pierce_Murphy/life-is-a-fine-line/life-is-a-fine-line/)                        |
| Back to the Seventies     | Amarent        | funk, instrumental   | 2:54   | [FMA](https://freemusicarchive.org/music/amarent/anew/back-to-the-seventies/)                                           |
| The Pirate And The Dancer | Rolemusic      | electronic, chiptune | 4:04   | [FMA](https://freemusicarchive.org/music/Rolemusic/The_Pirate_And_The_Dancer/04_rolemusic_-_the_pirate_and_the_dancer/) |

All five are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) by their artists. The labels in `labels/fma/` are our own annotations of these recordings.

Any later recordings or sound samples will be public domain or CC-licensed and listed here. Anything bundled with the app also goes in `THIRD_PARTY_NOTICES.md`.
