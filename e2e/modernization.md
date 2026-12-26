# Compatibility roadmap after Mesh 1.1.1 and Stryker 0.3.0

Baseline at `e314a7f`. Versions below are a snapshot. Recheck npm dist-tags,
advisories and the support tables before selecting upgrade commits.

## Where installation breaks

[Mesh](https://registry.npmjs.org/@diogovcs%2fgraphql-mesh/1.1.1) and
[Stryker](https://registry.npmjs.org/@diogovcs%2fstryker-mutator/0.3.0)
have no ordinary runtime dependencies or Node engines in their published
manifests. Both require the exact peer `@nrwl/devkit@15.0.4`. Mesh also
requires dotenv 10.0.0. The source versions 1.1.0 and 0.2.7 are build inputs.
Use release tags and the candidate planner for comparisons.

Local Linux results using npm tarballs and the installed Nx CLI

| Consumer                                                              | Result                                                                                                                  | What it establishes                                                                                            |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Node 18.20.8, npm 10.8.2, Nx 15.0.4, TS 4.8.4, integrated             | Both generator dry runs pass with lockfile v2                                                                           | Clean peer resolution works independently of the pinned fixture                                                |
| Same versions, npm lockfile v3                                        | Both dry runs fail in Nx 15 npm lock parsing, `mapPackages`                                                             | Regenerating only the lock as v2 restores generation                                                           |
| Node 24.24.0, npm 11.21.3, Nx 24.2.1, TS 5.9.3                        | Both installs fail with ERESOLVE                                                                                        | Old Devkit requires Nx 14–16. The range does not establish support for every version in it                     |
| Same modern toolchain, npm workspaces, matching @nx/js and @nx/devkit | Nx generates and shows a tsc library at packages/math. Both published plugins fail to load after diagnostic peer bypass | Old Devkit imports `nx/src/config/workspaces`, removed in modern Nx. Widening the peer range alone cannot work |

Reproduce strict installs with [test:peers](README.md#checking-a-fresh-npm-installation).
The package-based control used `nx g @nx/js:lib packages/math --name=math --bundler=tsc --unitTestRunner=none --linter=none --interactive=false --skipFormat --skipPackageJson`.
Never use the diagnostic bypass as a compatibility gate. The regular locked
fixture deliberately seeds dependencies and uses legacy peer resolution.
Its local gateway and mutation runs exercise executors separately from
generator dry runs. Add full generation through execution before claiming a new preset.

Both plugins appear in the [community list](https://github.com/nrwl/nx/blob/master/astro-docs/src/content/approved-community-plugins.json).
The [listing criteria](https://nx.dev/docs/kb/publish-plugin) call for automated
E2E, a pinned @nx/devkit dependency, no direct nx dependency or peer and a
repository URL. Existing listings do not demonstrate current compatibility.
Check the final packed manifests and leave any upstream listing PR to Diogo.

## Exposure and first fixes

A fresh npm 10.8.2 audit of both published tarballs together with Nx 15.0.4
and TypeScript 4.8.4 (lockfile v2, before generation) reported **9 high**
and no other severities. npm attributed both plugin entries to @nrwl/devkit.
The underlying matches were nx, semver, minimatch and js-yaml. Updating the
repository's own semver pin cannot repair those consumers.

Reproduce the larger workspace scans with `npm audit --json` at the root and in `e2e/consumer`, plus
`npm audit --omit=dev --json` at root. The npm bulk advisory endpoint matched
these unique package names by highest severity across locked versions
(excluding dev-marked entries in the second row). CLI totals also include
packages affected through their dependencies.

| Lock scope              | Critical | High | Moderate | Low |
| ----------------------- | -------: | ---: | -------: | --: |
| Workspace               |       11 |   41 |       22 |   7 |
| Workspace excluding dev |        5 |   25 |       11 |   5 |
| Installed test fixture  |        4 |   24 |       14 |   2 |

The five critical matches outside dev entries include Babel traversal via
Babel core, cross-spawn via execa, form-data via axios, shell-quote via
React Native CLI tools and fast-xml-parser via the React Native iOS CLI.
Review untrusted build inputs, Windows subprocess arguments and outbound
multipart requests first. Presence of mobile tooling in this lock alone
does not imply that the generated gateway invokes it.

These trees differ from what users deploy. Audit a freshly generated app's
production lock separately on each upgrade. Avoid blanket forced audit fixes.

1. **Gateway runtime, urgent patch candidate.** The Mesh generator adds CLI
   0.82.7 and graphql 16.6.0 to consumers even though the repository CLI is a
   dev tool. [Static file access](https://github.com/advisories/GHSA-j2wh-wrv3-4x4g)
   affects users enabling serve.staticFiles (absent from our templates).
   Leave that option disabled on affected deployments. [GraphQL resource use](https://github.com/advisories/GHSA-9pv7-vfvm-6vr7)
   matters on untrusted requests. Test CLI 0.82.35 (fix starts at 0.82.22)
   and a currently patched GraphQL 16 together. Check JSON Schema 0.37.5,
   mock 0.15.6 and naming-convention 0.13.5 against that set. The locked
   fixture requests ^0.10.32 for naming-convention and ^0.3.0 for cross-helpers,
   while the generator requests 0.13.5 and 0.1.0 respectively. Compare schema,
   split YAML, env loading, build, start, serve and customized migration.
   Update existing apps explicitly since changing a template only helps new apps.
2. **Build and CI, independent maintenance PRs.** Check semver 6.3.0 → 6.3.2
   against release planning and malformed input tests. Trace critical Babel
   traversal and form-data advisories to their callers before updating locks.
   Nx 15 has [command](https://github.com/advisories/GHSA-w2vw-w76x-qr89),
   [socket](https://github.com/advisories/GHSA-w3vv-58gj-gw77) and
   [migration](https://github.com/advisories/GHSA-hrvq-x7jp-36xv) advisories.
   Keep untrusted workspaces away from credentials and disable the daemon in
   tests. Node 18 and Nx 15 are historical controls only. Update old CodeQL
   actions and the undeclared unit action input flagged by actionlint separately.
3. **Executor structure, intended nonbreaking.** Resolve the consumer's local
   runner and pass argument arrays instead of shell strings or downloading via
   npx. Scope env changes and restore on errors. Test spaces, missing tools,
   nonzero exits and child cleanup. Check Mesh build imports (tsc-alias,
   node-typescript-compiler and CLI) and serve's ts-node-dev in an app created
   from scratch. Check Stryker's TS transpilation and Jest config preservation.
   Audit the root Stryker 5.x dependency and nested package lock before removal.

## Version boundaries and decision gates

4. **Nx migration, breaking consumer boundary.** Keep a legacy maintenance line.
   First decouple plugin adapters from workspace build migrations. Try pinned
   @nx/devkit 23.3.3 (declares Nx 22–24 peers) on Node 24 and test public
   APIs for project discovery, root paths, targets and project.json versus
   package.json. Replace generated @nrwl/jest and @nrwl/linter targets with
   version-matched @nx/jest and @nx/eslint equivalents. Migrate the build
   workspace one Nx major at a time with matching first-party plugins and
   supported intermediate Node/TS versions. Validate independent versioning
   before replacing @jscutlery/semver. Require approval before dropping Nx 15.
5. **Stryker, separate breaking toolchain change.** Fixture 6.3.0 and generated
   ^6.3.0 differ from root 5.x. Remove the obsolete html-reporter package
   only after checking built-in HTML output. Follow the [core changes](https://github.com/stryker-mutator/stryker-js/blob/master/packages/core/CHANGELOG.md)
   through 7 (type-check disabling default), 8, 9 and 10 (drop Node 16, 18,
   20 respectively). Trial aligned core and Jest runner 10.2.0 on Node 24.
   Require nonzero discovery, per-test coverage, killed TSX and surviving
   mutants, threshold failure and incremental reuse. Add an opt-in Vitest
   lane separately ([runner since 7](https://stryker-mutator.io/docs/stryker-js/vitest-runner/),
   10.2.0 requires Vitest >=2).
6. **Mesh architecture, opt-in major.** [v0 to v1](https://the-guild.dev/graphql/mesh/v1/migration-from-v0)
   changes .meshrc and generated .mesh SDK workflows to TypeScript composition,
   supergraph SDL and a separate Hive Gateway. Evaluate compose-cli 1.8.4
   and gateway 1.16.5 as migration references, then verify maintained versions
   before adoption. Preserve custom main, transforms, Jest and TS settings.
   Require explicit migration and a rollback path.

## Proposed CI expansion

Use the [Nx release policy](https://nx.dev/docs/reference/releases),
[Node table](https://nx.dev/docs/technologies/node/introduction) and
[TS table](https://nx.dev/docs/technologies/typescript/introduction).
Start on Linux with Node 24 and TS 5.9.3. Pin exact patches in each lock.

| Nx snapshot    | Official Node lines    | Proposed extra checks                                               |
| -------------- | ---------------------- | ------------------------------------------------------------------- |
| 22.7.12 LTS    | ^20.19, ^22.12, 24, 26 | 22.18+ within 22, 26                                                |
| 23.3.3 LTS     | ^22.12, 24, 26         | 22.18+ within 22, 26                                                |
| 24.2.1 current | ^22.13, 24, 26         | 22.18+ within 22, 26 and TS upper boundary (24.2 allows >=5.9 <7.1) |

Keep all current Windows, macOS and Linux candidate, migration and security
gates. For each proposed supported major, require npm integrated and
package-based installs on all three OSes using identical candidate tarballs.
Then add pinned pnpm and Yarn with node_modules on Linux and promote passing
combinations across OSes. Test Yarn PnP independently. Start with JS/TS
libraries, React/Jest and Node gateways, then Angular, Nest/Express, Next,
Remix/Router, Vue/Nuxt and React Native/Expo using matching generators.
Track Webpack, Vite and test runner differences in the [inventory](frameworks.md).
All proposed combinations remain unverified until actual generated projects
pass. Keep controls and failed probes visible without weakening release gates.
