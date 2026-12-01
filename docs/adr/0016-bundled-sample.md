# 16. A bundled sample recording

- Status: accepted
- Date: 2026-12-01

## Context

Someone who opens the app without an audio file to hand should still see what it does, and the browser tests should run the whole path on a real recording, not only on the synthetic clip. The plan allows only public-domain or CC-licensed audio in the app, and the app makes no runtime calls to other sites.

## Decision

- **One GuitarSet take.** The sample is `01_Rock3-117-Bb_comp` from GuitarSet (CC BY 4.0), already used for evaluation ([ADR 0007](0007-first-real-recordings-guitarset.md)): 33 s of acoustic rock comping in Bb major at 117 BPM, I–V–vi–iii–IV–I–IV–V twice. It was picked from the takes the detector gets right (key, tempo, 99% of chords, 5 of 5 cadences) so the demo shows the analysis working; a full-band mix would show its limits better, but the FMA mixes are 3–5 minutes long and not yet labelled.
- **Lossless FLAC, served from the app's origin.** `public/samples/guitarset-rock-bb.flac` (1.2 MB, converted with `afconvert`, bit-identical audio). A lossy format would be smaller but could change what the detector hears; Chromium, Firefox and Safari all decode FLAC with `decodeAudioData`. Vite copies it to the build as is, and "Try a sample" fetches it from the same origin, so the no-network rule holds.
- **Credit in the interface.** CC BY asks for attribution where the work is used, so the credit, a source link and the licence link sit under the button, as well as in `THIRD_PARTY_NOTICES.md` and `docs/data-sources.md`.

## Consequences

- The build grows by 1.2 MB, loaded only when the button is pressed.
- The smoke test asserts the detected key, tempo, first chord and a cadence explanation on real audio, so a detection change that breaks this take fails the browser tests as well as moving the eval scores.
- The sample is solo guitar and flatters the detector; the README and the evaluation figures say how it does on harder material. Its key reads as uncertain (an all-diatonic I–V–vi loop fits the relative minor almost as well), which also shows the confidence warning.
