# soundscape

The music theory of your recording. Drop in an audio file and get a readable breakdown: key and mode, tempo, a chord timeline with Roman numerals, cadences, and plain-language explanations of what the harmony is doing. Analysis runs in your browser; the file never leaves your device.

> Status: early development. The first milestone is an accuracy spike: measure key, chord and tempo detection against a test set with exact ground truth before building any product interface. The synthetic test set (`npm run testset`) and the evaluation harness (`npm run eval`) are in place; key detection (92% exact), tempo and beat tracking (tempo right on 11 of 12 pieces), chord detection (98% major/minor recall), and Roman numerals and cadences on top of them work on it. On real recordings (GuitarSet, solo guitar), chords reach 66% major/minor recall and the key is close 88% of the time, but the exact key (58%) and tempo (62%) still fall short of the go/no-go bar.

## Stack

- React 19 for the interface; analysis in plain TypeScript, later in a Web Worker
- Vite 8, TypeScript 7 (strict), oxlint, Prettier
- Vitest for unit tests, Playwright for a browser smoke test

The analysis (key profiles, chroma, chord templates, beat tracking) is written in this repository, not taken from a library; see [docs/architecture.md](docs/architecture.md).

## Run it

Requires Node 24 or later.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## Check it

```bash
npm run check      # types, lint, formatting, unit tests, docs
npm run test:e2e   # production build in headless Chromium
npm run testset    # render the synthetic test set to testset/
npm run eval       # score the analysis on it
npm run import:guitarset && npm run eval -- --set realset/guitarset   # real recordings; see docs/data-sources.md
```

## Docs

- [Architecture](docs/architecture.md)
- [Decisions (ADRs)](docs/adr/)
- [Standards](docs/standards.md)
- [Dependencies](docs/dependencies.md)
- [Data sources](docs/data-sources.md)
- [How it was built with an AI agent](docs/ai-workflow.md)

## Licence

MIT. Third-party data and assets are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
