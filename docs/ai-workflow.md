# How soundscape is built with an AI agent

soundscape is written by an AI coding agent (Claude Code), steered by a person.

- [`CLAUDE.md`](../CLAUDE.md) and [`AGENTS.md`](../AGENTS.md) hold the house rules: where code goes, what must stay pure, and that `npm run check` passes before work is called done.
- [The `soundscape-dev` skill](../.claude/skills/soundscape-dev/SKILL.md) says how to run, check and preview the app.
- [Architecture decision records](adr/) keep decisions, so a later session reads them instead of re-deciding.
- The roadmap is a list of small, ordered steps kept as working notes outside the repository. A session works through them one at a time: after each step it runs the checks, updates the docs that step touched, commits and moves on. When a session grows long, it writes a short handoff note so a fresh session can resume without rediscovering anything, and lessons from each resume go back into the handoff procedure.
- A change to detection is scored on both the synthetic set and the real recordings, and the scores go in its commit message.
- The pre-commit hook runs `npm run check`, so a commit that fails the checks does not land.

The project starts with a measurement, not a feature: a synthetic test set with exact answers and a harness that scores the detectors on it. The agent checks its own work with those scores, unit tests, Playwright browser tests and screenshots of its own builds. Audio features are checked in the browser too: tests record the Web Audio oscillators the app starts, and timing was measured with recorders on the audio graph before the numbers went into an ADR. What only a person can judge, such as whether an explanation reads well to a musician, is listed separately and done last.
