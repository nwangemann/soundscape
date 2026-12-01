# Changelog

## Unreleased

- Confidence: each chord and key segment carries a 0–1 confidence from the margin of its detector's score over the runner-up ([ADR 0013](docs/adr/0013-confidence-from-score-margins.md)). The chord timeline shades blocks by it (uncertain chords faded with a dashed outline and explained under the timeline), and the results header shades the key and warns in words when a related key fits almost as well. `npm run eval` prints accuracy by confidence bin; on GuitarSet, chord MajMin rises from 55.5% in the lowest bin to 88.3% in the highest, and exact key from 60.1% to 90.3%. Detection results are unchanged on both sets.
- Upload screen: drop an audio file anywhere on the page or pick one; unsupported, empty and undecodable files get a plain-language message; progress names the step in progress. A Playwright test checks that the page and its worker fetch nothing but the app's own files while a clip is analysed.
- M0 gate verdict: go, provisional on the full-band check ([ADR 0011](docs/adr/0011-m0-gate-verdict.md)). GuitarSet passes key, chords, tempo on steady grooves and speed; the five FMA mixes analyse in 1.6–1.8 s per 4 minutes and await labels.
- Evaluation set of five CC BY 4.0 full-band mixes from the Free Music Archive (audio not committed): `npm run import:fma -- --download` fetches and converts them, `labels/fma/` holds a label file per track to fill in by ear, and `npm run eval -- --set realset/fma` scores the labelled ones. Beats are scored only on pieces with tapped beats.

- Chord templates gain seventh-chord variants (major and dominant seventh over major triads, minor seventh over minor), and the switch cost drops to 0.15. GuitarSet MajMin 66.6% → 72.8% (jazz 48% → 60%, funk 46% → 56%), key exact 72.0% → 77.5%, numerals 56.3% → 63.2%; synthetic MajMin 98.2% unchanged, root 98.3% → 96.4% (leading-tone chords read as dominant sevenths).
- Tempo scores each beat period with the autocorrelation at half and twice the period as well (a metrical comb), with the prior moved to 130 BPM and 0.75 octaves. GuitarSet tempo within 4% 62.2% → 79.4%, beat F 55.9% → 62.5%; synthetic tempo 11/12 → 12/12.
- Chord-aware key: after chord detection, each key segment is re-decided between its key and its neighbours (relative, a fifth either way, parallel) from profile fit, diatonic chord share, tonic share and the closing chord. GuitarSet key exact 58.2% → 72.1%, numerals 45.4% → 55.9%; synthetic key exact 92.2% → 99.2%.
- Real-recording evaluation on GuitarSet (CC BY 4.0, not committed): `npm run import:guitarset` converts its annotations, and `npm run eval -- --set realset/guitarset` scores them. First results: key exact 58.2%, close 88.1%, MajMin 66.0%, tempo within 4% 62.2%.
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
