# Locked modern consumer checks

This supersedes the initial one-off observations in the parent README. The
private adapter, not the released package, is under test. Its archive includes
the initial README. Changing packaged files requires updating all locks.

Use Node 24.22.3 and npm 11.19.1 from spikes/stryker. These commands each
create a workspace with spaces and leave it for inspection only on failure.

```sh
npm --prefix proof run proof -- 22 npm
npm --prefix proof run proof -- 23 npm
npm --prefix proof run proof -- 24 npm
MANAGER_CLI=/absolute/path/to/pnpm.cjs npm --prefix proof run proof -- 24 pnpm
MANAGER_CLI=/absolute/path/to/yarn.js npm --prefix proof run proof -- 24 yarn
```

Provide a final absolute archive path to use the same packed bytes across
jobs. Otherwise the test packs locally. All commands verify SHA-512 before
install. Pin pnpm 10.28.0 (hoisted, strict peers) and Yarn 4.19.0 (node_modules).
The alternate fixture pins Babel 7 for Jest's syntax plugins and declares
Node types and Devkit explicitly. npm uses strict ci. Never regenerate locks
during verification. Refresh them in reviewable changes using the identical
plugin.tgz in each fixture and inspect peer diagnostics.

The first-party React generator creates a library. A Jest global verifies
custom config loading. The package-only TypeScript project is a local fixture
with no project.json. Both use the installed plugin generator. Check a
real heading kill, a covered survivor, reuse of every mutant and a failing
100% break threshold. Exclude transient Stryker sandboxes from Nx discovery.
The Nx 24 npm row also generates an Nx JS library with Vitest, then wires the
executor explicitly. Require a runtime kill and a separate compile error.

## Before a production major

1. Port only verified paths. Require an opt-in migration preview with a
   conflict report, preserved custom configs, and existing multi-project,
   incremental, filter, cancellation and failure tests. Keep legacy gates.
2. In an unprivileged job build one versioned archive from the reviewed SHA.
   Bind its digest, version, base commit and lock digests in a manifest.
   Replace only the local candidate reference in temporary locks using the
   verified digest. Reject transitive changes. For Yarn prepare and verify
   the candidate lock once before fan-out. Never rebuild in matrix jobs.
3. Require Windows, macOS and Linux on each proposed Nx major with matching
   first-party tooling. Start Node 24 then probe each supported Node 22
   floor and 26 separately. Require both layouts and every advertised manager
   and runner. Verify installed bytes, fail on zero tests, retain reports and
   run unit, lint, build, migration, dependency review and CodeQL at that SHA.
4. Require explicit major approval. Only after successful main gates permit
   the existing protected publisher to consume those exact bytes. No PR
   credentials. Reject stale SHA, mismatched hashes or incomplete jobs.
   Verify npm integrity, provenance and tags before rollout. A prerelease
   channel needs separate approval and tooling before use.
5. Keep 0.3.0 available. Roll back consumers by restoring their snapshot of
   Node, Nx, package manifest, lock and configurations and reinstalling frozen.
   Stop promotion on regressions and ship a reviewed correction through all
   gates. Do not republish, delete releases or silently move tags.

## Linux evidence and open questions

With Node 24.22.3, TypeScript 5.9.3, Jest 30.5.2 and Stryker 10.2.0,
npm 11.19.1 passed on Nx 22.7.12, 23.3.3 and 24.2.1. Each React dry
run found three tests. Each package-only run killed three mutants and
covered a survivor, reused four of four, then returned 1 at 75% against
100%. The Nx 24 npm case additionally passed Vite 8.4.6 / Vitest 5.1.2
and the 10.2.0 checker. This proves an explicit target, not a Vitest preset.

Node 24 is in all three [Nx ranges](https://nx.dev/docs/technologies/node/introduction).
[Core](https://registry.npmjs.org/@stryker-mutator/core/10.2.0) and both
runner packages require Node >=22. The [Vitest runner](https://registry.npmjs.org/@stryker-mutator/vitest-runner/10.2.0)
declares Vitest >=2 and the [checker](https://registry.npmjs.org/@stryker-mutator/typescript-checker/10.2.0)
declares TS >=3.6. Vitest 5.1.2 itself requires ^22.12, ^24 or >=26.
These constraints exclude Node 20. Other Node versions, TS 6, Yarn PnP,
other frameworks and operating systems remain untested.

The Nx 24 Yarn node_modules run passed with peer warnings. Yarn's
`explain peer-requirements` flags the adapter not forwarding nx to Devkit
and similar upstream Nx links, plus Babel, ESLint and Vite expectations.
The root supplies Nx. Do not advertise clean Yarn peer compatibility.
The initial pnpm resolution selected Babel 8 for plugins requiring 7.
The alternate lock uses 7.29.21 without disabling strict peers.

Nx 24 pnpm 10.28.0 passed frozen install, React and package-only checks.
The shared manifest's workspaces field produced warnings on pnpm invocations
even with pnpm-workspace.yaml present. Both alternate managers reused all
four results and propagated the threshold failure. No PnP or isolated pnpm
layout was exercised. A previous archive failed the SHA-512 guard as expected.
