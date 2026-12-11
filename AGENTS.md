soundscape analyses the music theory of an audio file in the browser: key and mode, tempo, chords with Roman numerals, cadences and plain-language explanations. Built with Vite, React 19 and TypeScript 7. Detection is our own code in `src/core`; analysis runs on the device.

## Library APIs

Web Audio, Vite and any theory or audio library change between versions. Do not code from memory: read the installed package's types in `node_modules` first, then the docs for the installed version.

## Rules

- Use npm. Node 24+.
- `src/core` is pure TypeScript: no React or DOM imports. It must run in Node (tests, evaluation scripts) and in a Web Worker. Unit-test it.
- Detection changes are measured on the evaluation set, and the result goes in the commit message.
- No AGPL or non-commercial dependencies (for example essentia.js, madmom models).
- The app uploads nothing and makes no runtime API calls.
- Every data source goes in `docs/data-sources.md`, every dependency in `docs/dependencies.md`, every bundled asset in `THIRD_PARTY_NOTICES.md`.
- `README.md` is the front page, for visitors and users only: what the project is, what it does, how to use and run it, data credits, known limits in a user's words, docs links, licence. Checks, tests, CI, release steps, upkeep scripts, debug flags, repository layout, and anything about agents, plans or how something was verified go in `docs/development.md`, never in the README. `docs:check` enforces it: fix the README, do not loosen the check.
