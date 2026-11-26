# 1. Tooling

- Status: accepted
- Date: 2026-11-26

## Context

soundscape is a browser app whose core is signal processing and music theory written in TypeScript. That code must also run in Node, for the evaluation scripts, and later in a Web Worker. It needs strict types and a check that runs before every commit.

## Decision

- Vite 8 with the React TypeScript template, Node 24, npm. The same baseline as the other browser projects in this portfolio.
- TypeScript 7 (the native compiler) in strict mode with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.
- oxlint (the template default) instead of ESLint, and Prettier for formatting.
- Vitest for unit tests, Playwright for one smoke test against the production build.
- Husky runs `npm run check` before each commit; commitlint enforces Conventional Commits. A GitHub Actions workflow runs the same checks.
- MIT licence. Libraries under AGPL (essentia.js) or non-commercial terms (madmom's models) are ruled out, which is why detection is written here.

## Consequences

Writing detection ourselves costs time, but every step is measurable against the test set and nothing limits how the project is licensed.
