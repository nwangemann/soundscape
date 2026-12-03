# Dependencies

| Package                           | Why                                                                                                                                                                         |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@spotify/basic-pitch`            | Note detection for the melody, in its own worker (Apache-2.0, model weights included; pinned to 1.0.1); see ADR 0023                                                        |
| `@tensorflow/tfjs`                | Runs Basic Pitch's model on WebGL (Apache-2.0; `tfjs-layers` also MIT). Forced to 4.22 for Basic Pitch through `overrides`, because 3.x hangs in a Web Worker; see ADR 0023 |
| `react`                           | Interface                                                                                                                                                                   |
| `react-dom`                       | Renders the interface in the browser                                                                                                                                        |
| `@tonejs/midi`                    | Reads MIDI files (MIT; with its dependencies `midi-file` and `array-flatten`, both MIT); see ADR 0020                                                                       |
| `@commitlint/cli`                 | Checks commit messages                                                                                                                                                      |
| `@commitlint/config-conventional` | Conventional Commits rules for commitlint                                                                                                                                   |
| `@playwright/test`                | Browser smoke test                                                                                                                                                          |
| `@types/node`                     | Node types for config files and scripts                                                                                                                                     |
| `@types/react`                    | React types                                                                                                                                                                 |
| `@types/react-dom`                | React DOM types                                                                                                                                                             |
| `@vitejs/plugin-react`            | React support in Vite                                                                                                                                                       |
| `husky`                           | Git hooks that run the checks                                                                                                                                               |
| `oxlint`                          | Linter                                                                                                                                                                      |
| `prettier`                        | Formatter                                                                                                                                                                   |
| `typescript`                      | Type checking                                                                                                                                                               |
| `vite`                            | Dev server and build                                                                                                                                                        |
| `vitest`                          | Unit tests                                                                                                                                                                  |
