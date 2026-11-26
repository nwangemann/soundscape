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

## Preview pane

The workspace `.claude/launch.json` defines `soundscape-web` on port 5175, so it does not clash with elemental (5174) or another Vite app on 5173.

## Gotchas

- The Playwright preview server uses port 4175, not Vite's default 4173: elemental uses 4173, and `reuseExistingServer` would otherwise test the wrong app when both run.
- Prettier realigns markdown tables. Find a table row by its first cell when editing it with a script, then run Prettier. `docs:check` catches a missing dependency row at commit time.
- Scripts run with Node 24's built-in TypeScript support, so imports inside `src/core` that scripts reach use explicit `.ts` extensions.
