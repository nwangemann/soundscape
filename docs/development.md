# Development

How to check and evaluate soundscape. To run it, see the [README](../README.md#run-it).

## Test and evaluate

```bash
npm run check      # types, lint, formatting, unit tests, docs
npm run test:e2e   # production build in headless Chromium
npm run testset    # render the synthetic test set to testset/
npm run eval       # score the analysis on it
```

Every change to a detector is measured with `npm run eval`, and the figures in the README come from it.

The evaluations on real recordings (GuitarSet, the Free Music Archive mixes and the melody) need downloaded data; see [data-sources.md](data-sources.md). Five Creative Commons full-band mixes are set up for evaluation and await hand labels.

`check` also reads the README and fails on development detail there (commands like these, CI, release steps, agent files): that belongs in this file.
