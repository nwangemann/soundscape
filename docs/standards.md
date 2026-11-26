# Standards

- Strict TypeScript with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.
- Components PascalCase, modules camelCase, named exports.
- `src/core` stays free of React and DOM imports, so it runs in Node, the browser and a worker alike.
- Accuracy claims are measured: any change to detection reports its effect on the evaluation set.
- Audio stays on the device. The app uploads nothing and makes no runtime API calls.
- Every data source is free and recorded in `docs/data-sources.md`; every dependency is listed in `docs/dependencies.md` (`npm run docs:check` enforces this). Copyleft (for example AGPL) and non-commercial licences are not used.
- Accessibility: the interface is fully keyboard-usable with a visible focus ring, text meets WCAG AA contrast, and every chart has a text equivalent.
- Conventional Commits. `npm run check` must pass before every commit (pre-commit hook) and in CI.
