# 23. Melody line with Basic Pitch

- Status: accepted (go)
- Date: 2026-12-02

## Context

A melody lane under the chords needs note transcription, which our chroma-based core cannot do. `@spotify/basic-pitch` 1.0.1 (Apache-2.0) is a small polyphonic note model run with TensorFlow.js. Before adding it we measured it outside the repo, in a scratch Vite 8 app that runs it in a module Web Worker the way the analysis worker runs, and checked its size, licences, worker behaviour, speed and accuracy.

### What was measured

- **Licences.** `@spotify/basic-pitch` is Apache-2.0, and so are its code and the model weights it ships. Its runtime tree is `@tensorflow/tfjs` (Apache-2.0; `tfjs-layers` Apache-2.0 and MIT) and `@tonejs/midi` (MIT, already a dependency), plus MIT, BSD and ISC helpers. Nothing is AGPL or non-commercial, and no package ships a NOTICE file.
- **Size.** The model is 16,782 parameters: `model.json` (175 kB) and one weights file (742 kB), 434 kB gzipped. The worker chunk with TF.js and Basic Pitch is 1.87 MB minified, 286 kB gzipped and 218 kB with Brotli. Together that is about 0.7 MB over the wire, loaded only when the melody runs.
- **TF.js 3 fails in a worker.** Basic Pitch declares `@tensorflow/tfjs ^3.2.0`, which installs 3.21.0. In a worker its WebGL backend hangs on the first read-back, because `setTimeoutCustom` tests a bare `window` and the ReferenceError is lost in a promise. Defining `window` as `undefined` gets past that, but then 2 of 12 test clips fail with "Failed to compile fragment shader". TF.js 4.22.0 tests `typeof window` and ran all 12 clips. Its notes match 3.21's exactly on the clips both could run.
- **Speed** (Chromium, WebGL through ANGLE Metal, Apple M1 Pro, in a module worker). The model loads in under 20 ms from the app's own origin. Inference takes 0.6–1.3 s per 20–52 s clip, about 3% of the clip's length; the first run adds about 1.5 s for shader compilation. Turning model output into notes takes another 0.2–1.1 s. A 4-minute song should take about 8–12 s, so it runs as a second stage after the chords appear. TF.js's CPU backend took 744 s on the 33 s sample (22× slower than real time) and is no fallback.
- **Memory.** `BasicPitch.evaluateModel` does not dispose its tensors. In one worker, GPU memory grew by about 1 MB per second of audio (408 MB after 12 clips).
- **Accuracy.** Note F-measure: onset within 50 ms, exact MIDI pitch, offsets ignored. "Top line" is the share of 10 ms frames where the highest estimated note equals the highest reference note. Thresholds: onset 0.5, frame 0.3, minimum note 11 frames (Basic Pitch's Python defaults). The README's 0.25/0.25/5 found more notes but cut precision by 0.2–0.4 everywhere and is not used.

| Set                                           | Clips | Note F (range)   | Precision | Recall | Top line |
| --------------------------------------------- | ----- | ---------------- | --------- | ------ | -------- |
| Synthetic set (exact notes from the arranger) | 4     | 0.83 (0.77–0.90) | 0.71      | 1.00   | 0.88     |
| GuitarSet solos (single melody line)          | 5     | 0.76 (0.66–0.87) | 0.74      | 0.81   | 0.78     |
| GuitarSet comping, incl. the bundled sample   | 2     | 0.73 (0.70–0.75) | 0.87      | 0.62   | 0.58     |

GuitarSet was in Basic Pitch's training data (the paper lists 648 GuitarSet training tracks), so its rows flatter the model; the synthetic rows are held out. On the synthetic set every note is found, and the extra notes are mostly octave overtones of the additive synth. No full-band mix with note labels was available, so behaviour on mixes with vocals is unmeasured. The paper and README both say it works best on one instrument.

## Decision

Go, with these conditions.

- **Dependency.** Add `@spotify/basic-pitch` 1.0.1, and force `@tensorflow/tfjs` to 4.22 with an npm `overrides` entry. That is outside Basic Pitch's declared range, but it is the version that runs in a worker, and its output matched 3.21's on every clip both could run. Basic Pitch's own MIDI writer is not used.
- **Model served by the app.** Copy the model files unchanged to `public/models/basic-pitch/` and load them from the app's own origin. List them in `THIRD_PARTY_NOTICES.md`. Nothing is fetched from elsewhere.
- **A separate worker, loaded on demand.** Inference runs in its own module worker (`src/worker/melody.worker.ts`), started after the chord analysis has posted its result. The first load and the chord timeline do not wait for it, and the main bundle does not grow. TF.js stays out of `src/core`.
- **Tensor hygiene.** Wrap each run in a TF.js engine scope, or dispose the tensors directly, so memory returns to its starting level after every file. A test runs the worker on two clips in a row and checks `tf.memory()`.
- **WebGL or nothing.** If the WebGL backend is not available, the lane is not shown. A short note says melody detection needs graphics acceleration. CPU inference is too slow to offer.
- **Pure post-processing in core.** Turning notes into a single melody line (the highest note at each moment, short notes and overtone doublings removed) is pure TypeScript in `src/core/melody.ts`, unit-tested and kept separate from inference.
- **Honest labelling.** The lane is labelled as detected notes, works best on a single instrument or a clear lead, and is marked beta for full mixes.
- **Evaluation in a browser.** Node's CPU backend is too slow for the evaluation set. The melody score is measured by a Playwright script that runs the built worker in Chromium. It reports note F and top-line accuracy on the synthetic set and GuitarSet solos, and its numbers go in the commit message like other detection changes.

## Follow-up: the melody line (2026-12-02)

`src/core/melody.ts` turns the notes into one line: overtones removed, notes under 0.1 s dropped, then the highest note at each moment. Measured with `npm run eval:melody` on the whole synthetic set (19 pieces) and all 180 GuitarSet solos:

| Set             | Raw note F | Raw top line | Line note F | Line top line |
| --------------- | ---------- | ------------ | ----------- | ------------- |
| Synthetic set   | 78.7%      | 87.8%        | 89.2%       | 84.5%         |
| GuitarSet solos | 81.9%      | 83.7%        | 81.8%       | 84.5%         |

The raw numbers on the larger sets match the measurements above. Overtone removal first treated any quieter note an octave, a twelfth or two octaves above another as its overtone. That cut the synthetic top line from 88% to 64%, because real chord tones sit at those intervals over a bass that is about as loud (median loudness ratio 1.05). Basic Pitch's octave ghosts are about half as loud as their note (median 0.55). A sweep over loudness ratio (0.5–1), onset window (0.03–0.15 s), minimum length (0.06–0.15 s) and the set of intervals chose a ratio of 0.7 and a window of 0.1 s, in the middle of a plateau where every setting scored within a point. Most remaining false notes are not overtones at all: of 1,983 on the synthetic set, only 133 sit above the reference's top note. The parameters were tuned on the sets they are scored on.

## Consequences

The app gains its first machine-learned component, about 0.7 MB fetched only when the melody runs. The TF.js override has to be checked whenever Basic Pitch updates. Headless Chromium without a GPU falls back to SwiftShader, which makes inference very slow, so the e2e tests start the melody worker with GPU flags or check only that the lane appears. The melody line could later feed the analysis itself, for example non-chord tones or melodic cadences, but this ADR does not do that.
