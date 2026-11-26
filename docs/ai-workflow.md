# How soundscape is built with an AI agent

soundscape is written by an AI coding agent (Claude Code), steered by a person.

- [`CLAUDE.md`](../CLAUDE.md) and [`AGENTS.md`](../AGENTS.md) hold the house rules: where code goes, what must stay pure, and that `npm run check` passes before work is called done.
- [The `soundscape-dev` skill](../.claude/skills/soundscape-dev/SKILL.md) says how to run, check and preview the app.
- [Architecture decision records](adr/) keep decisions, so a later session reads them instead of re-deciding.
- The roadmap is a list of session-sized steps kept as working notes outside the repository. Each session does one step, runs the checks, commits and stops.
- The pre-commit hook runs `npm run check`, so a commit that fails the checks does not land.

The project starts with a measurement, not a feature: a synthetic test set with exact answers and a harness that scores the detectors on it. The agent checks its own work with those scores, unit tests, the Playwright smoke test and its own browser preview. What only a person can judge, such as whether an explanation reads well to a musician, is listed separately and done last.
