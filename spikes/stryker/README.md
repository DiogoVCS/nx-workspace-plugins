# Private Nx 24 React experiment

Run `npm --prefix proof run proof` from this directory. It leaves a temporary
workspace for inspection. Direct versions are fixed, transitive versions are
resolved afresh. This is a feasibility experiment outside the release pipeline.
Do not publish this package or use it to replace the production plugin.

## Result on Linux

Node 24.22.3, npm 11.19.1, Nx/React plugin/JS plugin/Jest plugin 24.2.1,
React 19.3.1, TS 5.9.3, Jest 30.5.2 and Stryker core/Jest runner 10.2.0.
The consumer installs the archive with strict peers. The React library uses
project.json inside an npm workspace and an inferred test target. This does
not prove support for package.json-only projects. Nx required ts-jest in the
graph even though this project's generated transform uses babel-jest.
Resolve binaries through package manifests. Nx 24 moved its CLI under dist.

The generated smoke test checks for a container. Add a heading assertion
to detect an empty component. Require both tests in the mutation report,
a kill attributed to the heading test, and byte preservation of the existing
Jest config and edited mutation config after a rejected re-generation.
Run full Jest discovery with per-test coverage. Keep the generated .cts file.
The spike exercises one TSX project only, with explicit runner installation.
It does not port the production generator's full option set.

## Decision gates

- Follow [Nx plugin guidance](https://nx.dev/docs/kb/publish-plugin).
  Use public tree operations and a pinned Devkit. 23.3.3 declares Nx 22–24
  peers and coexists here with first-party Devkit 24.2.1. Check each major
  in isolation before deciding whether one adapter suffices.
- Intersect [Nx Node](https://nx.dev/docs/technologies/node/introduction)
  and [TS](https://nx.dev/docs/technologies/typescript/introduction) ranges
  with actual peers. Stryker 10.2 requires Node >=22. Probe Node 22.12 for
  Nx 22/23, 22.13 for Nx 24, then 24 and separately 26. Check TS 5.9 first.
  Use matching first-party plugin versions throughout.
- Verify [Jest](https://stryker-mutator.io/docs/stryker-js/jest-runner/)
  across TS/JS config variants, multiple targets and both layouts. Test
  [Vitest](https://stryker-mutator.io/docs/stryker-js/vitest-runner/)
  (peer >=2) and TypeScript checker (peer >=3.6) independently, including
  type errors. Peer minima alone do not establish tested support.
- Keep the production executor name, filters, incremental mode and nonzero
  threshold failures. Verify cancellation and sandbox cleanup before replacing
  the synchronous spike process. Add npm, pnpm and Yarn installed tests and
  run the same candidate bytes on Windows, macOS and Linux before release.
- Opt in per project. Snapshot lock, config and targets. Dry-run the mapping,
  report conflicts and never overwrite user files. Compare old and new reports
  in separate workspaces. Roll back by restoring the snapshot, Node and Nx
  versions and reinstalling from the original lock with plugin 0.3.0.

## Security boundary

On the first probe npm audit reported 37 entries (4 high, 24 moderate,
9 low), zero with dev omitted because this is a tooling-only fixture.
The high chain is [parse5](https://github.com/advisories/GHSA-wp8c-jm64-5g84)
via jsdom and Jest. Investigate compatible jsdom upgrades separately.
Do not override a major across jsdom's declared range.

At 4587523 npm bulk advisory matching by unique package name and highest
matching severity found 11 critical and 40 high in the repository lock,
5 critical and 25 high excluding dev entries. These include build tooling
and are not the dependency tree of published tarballs. Prioritize Nx command
execution in CI and audit deployed Mesh HTTP, WebSocket and fetch paths
separately. Do not infer exploitability from audit counts.
