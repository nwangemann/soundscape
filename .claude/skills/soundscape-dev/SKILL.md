---
name: soundscape-dev
description: Run, check and preview the soundscape web app. Use before running any npm or npx command in this repo, and when the preview misbehaves.
---

# Working on soundscape

## Environment

Node 24+ must be on PATH. If `node` is not found, add your Node install's `bin` folder to PATH first. On this machine that is `~/.local/node/bin` (agent shells don't load it): prefix commands with `export PATH=~/.local/node/bin:$PATH &&`.

## Commands

- `npm run dev`: dev server at http://localhost:5173.
- `npm run check`: types, lint, formatting, unit tests and docs. Required before finishing.
- `npm run test:e2e`: builds, serves on port 4175 and runs the Playwright smoke test.
- `npx prettier --write <files>`: fixes formatting failures.
- `npm run testset`: renders the synthetic test set to `testset/` (git-ignored, ~10 s).
- `npm run eval [-- --analyzer core|oracle|bars44|constant|midi|musicxml|mxl|repeats] [--set dir] [--json file]`: scores the analysis on the synthetic set (default) or another set. Report its numbers in the commit message for any detection change.
- `npm run import:fma [-- --download]`: fetches the five FMA mixes listed in `labels/fma/tracks.json` into git-ignored `realset/fma/` (~37 MB, converted to WAV with `afconvert` or `ffmpeg`) and writes ground truth for the tracks whose label file is filled in; then `npm run eval -- --set realset/fma`.
- `npm run build && npm run eval:melody [-- --set synthetic|guitarset|all] [--limit n] [--cache file]`: scores the melody notes and line in Chromium on the GPU (~45 s synthetic, ~3 min for 180 GuitarSet solos). Keep `--cache` in the scratchpad when tuning `src/core/melody.ts`: it re-scores without running the model.
- `npm run eval:loops [-- --set realset/guitarset|testset] [--limit n] [--per-piece n] [--json file]`: scores `analyzeLoop` on 2, 3, 4 and 8-bar loops cut from a set (plus, on `testset`, the pop and modal pieces as written loops, in their own table; and a loop key table split by whether the tonic chord sounds), clean and degraded (~5 min for GuitarSet, ~2 min synthetic; several runs can go in parallel). Report it for any change to `src/core/loop.ts`.
- `npm run import:guitarset`: converts GuitarSet annotations in git-ignored `realset/guitarset/` (see `docs/data-sources.md`) to ground truth; then `npm run eval -- --set realset/guitarset` (~40 s, 180 clips).

## Preview pane

The workspace `.claude/launch.json` defines `soundscape-web` on port 5175, so it does not clash with elemental (5174) or another Vite app on 5173.

## Gotchas

- The Playwright preview server uses port 4175, not Vite's default 4173: elemental uses 4173, and `reuseExistingServer` would otherwise test the wrong app when both run.
- Prettier realigns markdown tables. Find a table row by its first cell when editing it with a script, then run Prettier. `docs:check` catches a missing dependency row at commit time.
- Scripts run with Node 24's built-in TypeScript support, so imports inside `src/core` that scripts reach use explicit `.ts` extensions.
- `git commit` runs the husky hook, which calls `npm`: export Node's PATH in the same command as the commit, or the hook fails with `npm: command not found`.
- `testset/` is not rebuilt automatically. After changing anything in `src/testset` (pieces, arranger, synth), run `npm run testset` before `npm run eval`, or the eval scores the old audio.
- commitlint rejects a sentence-case subject: write `feat: roman numerals…`, not `feat: Roman numerals…`.
- Detection changes are scored on both sets: GuitarSet for the gate, the synthetic set to catch regressions.
- Tuning scripts that sweep detector parameters belong in the scratchpad, not the repo; record the sweep's outcome in the ADR.
- `@tonejs/midi` is a CommonJS bundle: under Node's ESM loader only `default` exists, under Vite the named `Midi`. Import it as `* as` and take whichever is present (see `src/core/midi.ts`); a plain `import { Midi }` breaks `npm run eval`.
- Scratch scripts in the scratchpad can import repo modules by absolute path, but not bare packages (`@tonejs/midi`, `@playwright/test`): Node resolves those from the script's own folder. Reach packages through repo modules, or import `node_modules/<pkg>/index.mjs` by absolute path.
- `.claude/launch.json` is at the workspace level, so `preview_start` from this repo can't find `soundscape-web`. For a quick screenshot, run `npx vite preview --port 4176 --strictPort` in the background after `npm run test:e2e` has built `dist/`, then drive it with a scratch Playwright script.
- The `midi` analyzer in `npm run eval` writes each synthetic piece to MIDI starting on its first beat and shifts results back by `LEAD_IN_SECONDS`; it only works on the synthetic set.
- Print styles: Chrome applies `justify-items` to block layout too, so `.shell`'s `justify-items: center` shrinks block children to their content. The print CSS resets it; check print layout with `page.emulateMedia({ media: 'print' })` and `page.pdf()` in a scratch Playwright script (import `node_modules/playwright/index.mjs` by absolute path).
- `@tonejs/midi` 2.0.28 writes key signatures with the wrong offset (C major as 14 sharps); don't push to `header.keySignatures` when writing files.
- TF.js: `@spotify/basic-pitch` declares `@tensorflow/tfjs ^3.2.0`, but 3.x hangs in a Web Worker (its WebGL read-back tests a bare `window`) and fails shader compilation on some inputs. Keep 4.22 forced through `overrides` (ADR 0023). `BasicPitch.evaluateModel` leaks its tensors: wrap each run in `tf.engine().startScope()`/`endScope()`.
- Headless Playwright Chromium uses SwiftShader for WebGL, and Basic Pitch is then extremely slow. Launch with `--use-angle=metal --enable-gpu --ignore-gpu-blocklist` to use the real GPU on macOS. TF.js's CPU backend runs at about 22× real time, so don't evaluate the melody in Node.
- `vite preview` serves a file whose name contains `#` as the HTML fallback, even when the URL is percent-encoded. Rename such files (GuitarSet's `F#` takes) before serving them.
- Playwright refuses `test.use({ launchOptions })` inside a `describe`: launch flags (GPU on, GPU off) need a spec file each, as `e2e/melody-gpu.spec.ts` and `e2e/melody-nogpu.spec.ts` do, sharing `e2e/melody.ts`.
- The melody e2e reads the worker's hashed file name from `dist/assets`, so it needs a fresh build: `npm run test:e2e` builds, but with a server already running on 4175 (`reuseExistingServer`) a stale `dist/` is tested.
- In URLs built from GuitarSet ids, percent-encode the id (`encodeURIComponent`): the `#` in `C#` otherwise starts a fragment and the request 404s, which surfaces as "Unable to decode audio data".
- The melody's top-line metric counts frames where only the bass sounds, so on the synthetic set the melody line scores a few points under the raw top line by design (the line doesn't drop down to a held bass).
- The e2e specs are type-checked without the DOM library, so `getComputedStyle` or `window` inside `locator.evaluate` breaks `tsc -b`, and with it the e2e web server's build ("Process from config.webServer was not able to start"). Use Playwright assertions such as `toHaveCSS` instead.
- Reading a `page.pdf()` back needs `pdftoppm`, which may be missing. For a quick look at the print layout, `emulateMedia({ media: 'print' })` and take a full-page screenshot at 794 px wide (A4).
- Web Audio allows one `createMediaElementSource` per media element, ever: once the click track has routed the `<audio>` element, its sound goes only through that context. Never build a second graph for the same element, and closing the context silences it.
- The click scheduler re-syncs on `playing`, not `play`: syncing on both scheduled the first click twice. A re-sync cancels queued clicks (disconnects their envelopes) and queues them again, often just after Play on a busy machine, so a bare `OscillatorNode.prototype.start` recorder counts one heard click twice. Record with `e2e/clicks.ts` (`RECORD_STARTS` marks starts cancelled before their time) and judge `heardClicks`; the click e2e tests flaked under parallel load until they did.
- Measuring audio sync in the browser: a `ScriptProcessorNode` recorder adds about 43 ms of its own, so compare two signals only through identical recorders. A high-pass tap on the mixed output also catches the splice transients of the pitch-keeping stretch below 100% speed; tap the click oscillators directly instead. The ADR 0025 measurement script (a 240 s burst WAV, low-pass tap on the song, a tap on the oscillators) is the recipe.
- Page scripts the e2e specs inject (`addInitScript`, `page.evaluate`) are passed as strings when they touch `window` or Web Audio classes, since the specs compile without the DOM library.
- oxlint (`--deny-warnings`) rejects an object property named `then` (unicorn no-thenable), a helper declared inside a function that captures nothing (consistent-function-scoping: hoist it to module scope), and shadowed names such as a callback `c` inside a loop over `c` (no-shadow). Run `npx oxlint --deny-warnings src` early rather than at commit time.
- `npm run eval` averages beat F only over pieces with an audible beat (17 of the 21 synthetic pieces), so a scratch script that averages all 21 reads lower (93.3% where the eval says 99.9%). Compare scratch numbers with scratch numbers.
- Beat sweeps: cache per-take tracked beats, onset envelope and cue values to JSON in the scratchpad once (~2 min for GuitarSet), then sweep rules offline in seconds. ADR 0027 lists the cues already tried; check it before re-running one.
- A before/after eval needs the old code: run the baseline before editing, or in a `git worktree`. `git stash` while another eval runs in the background swaps the code under it.
- Loop key sweeps: `dev/scratch/loopkey.ts <set> <out.json>` caches each phone loop's chroma sum, detected and true chords, tracked and final key (~5 min GuitarSet); `dev/scratch/sweep.ts <cache>...` re-implements `refineKeysWithChords` offline (it matches the shipped rule on every loop) and scores variants in seconds. Copy them to the scratchpad and fix their absolute import paths if the repo moves. Re-cache after any change to chords, chroma or `analyzeLoopFeatures`.
- In e2e, `getByRole('slider')` also matches the `<audio controls>` seek bar (its UA shadow DOM keeps its presses); target the app's sliders with `input[type=range]`. Scroll an element into view before pressing at its `boundingBox()`: a press below the fold lands on `<html>`.
- Frame timing for an animated layer: in a scratch Playwright script (GPU launch flags as above), load the sample, then record 300 `requestAnimationFrame` intervals and compare median, p95 and max against the Off background. A single long frame can be a one-off: re-run before chasing it.
- One CSS animation's timing function applies to every property in its keyframes. To grow fast but fade slowly (the ripple rings), split them into two animations with their own curves.
- Hidden-tab behaviour can't be tested through Playwright: it keeps `document.visibilityState` at `visible` (headless or headed, launched or attached over CDP), and the headless shell never hides a tab. Launch Playwright's full Chromium yourself (`npx playwright install chromium` once; its binary is under `~/Library/Caches/ms-playwright/chromium-*/`) with `--remote-debugging-port=9333 --mute-audio`, then drive it over raw CDP (Node's `WebSocket`) and hide it with `Browser.setWindowBounds` `minimized`. `dev/scratch/hidden-click.mjs` is the recipe (click starts and scheduler ticks while hidden).
- Timing-sensitive e2e input (taps at a set interval): each Playwright `click()` takes a varying 30–100 ms round trip, and more when the suite runs in parallel, so a loop of clicks with `waitForTimeout` reads slow (600 ms taps read as 90 BPM). Schedule the presses inside the page with `setTimeout` and dispatch `pointerdown` (see the tap tempo test in `e2e/smoke.spec.ts`).
- Zip code (`src/core/zip.ts`) is cross-checked against Info-ZIP in the scratchpad: `zip -r`, `zip -0` and `cat file | zip out.zip -` (the piped form writes zip64 records even for a tiny file) must read back exactly, and `unzip -t` must accept archives from `src/testset/zip.ts`. Our reader and writer can share a mistake that their own round-trip tests miss.
- commitlint warns `footer-leading-blank` when a body paragraph starts with a word and a colon ("Info-ZIP: …"): it reads that line as a footer token. Reword it so the line doesn't start with `Word:`.
