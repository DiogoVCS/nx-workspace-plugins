# Installed plugin tests

Use Node 18.20.8 and npm 10.8.2. From the repository root run

```sh
npm ci
npx nx run-many --target=e2e --all --parallel=1 --skip-nx-cache
npx nx run graphql-mesh:test-migration --skip-nx-cache
```

For one plugin run `npx nx e2e graphql-mesh-e2e --skip-nx-cache` or
`npx nx e2e stryker-mutator-e2e --skip-nx-cache`.

Nx builds each dependency first. Each E2E suite creates a temporary integrated
workspace with spaces in its path, installs the locked consumer toolchain,
packs the plugin from dist, and installs the tarball offline. The consumer
uses legacy peer resolution and explicitly supplies build tools and runners.
This tests the installed entry points with those dependencies present.
It does not prove that installing the plugin alone supplies every dependency.
The first npm ci in each workspace may need registry access.

The separate Mesh migration test installs the built tarball with npm in a
fresh workspace. It reads the installed package’s `nx-migrations` entry,
loads the factory from `migrations.json`, then runs `nx migrate` twice using
a migration plan built from that entry. It checks that the first run adds
the start target and the second reports no changes. Both runs must preserve
the customized entry point, Jest, TypeScript and Babel files, and the shared
Babel preset version. This fixture uses npm install and may access the registry.

## Coverage on Nx 15.0.4

| Scenario | Linux with npm |
| --- | --- |
| Stryker generator, default preset, two nested projects and target paths | Passed |
| Angular, NestJS and Node generator output and invalid preset rejection | Passed (configuration only) |
| Real Jest runner with TS-only and JS-only Jest configs | Passed |
| Both Jest configs preserved byte-for-byte during and after success and threshold failure | Passed |
| File override, incremental output, killed and surviving mutants, threshold failure, cleanup after both outcomes, missing config | Passed |
| Mesh directory and tags preview | Dry run only |
| Packed Mesh generator, split and single YAML build and serve, local GraphQL queries, missing config failure and port cleanup | Passed |
| Single-file Mesh build with local JSON Schema, TypeScript artifacts, compiled copy, invalid YAML | Passed |
| Mesh build with absolute env file, start and GraphQL query against a loopback HTTP source | Passed |
| Installed Mesh migration manifest and factory, custom file preservation and repeat run | Passed |
| Windows and macOS | CI jobs configured, pending verification |
| Package-based workspaces, Yarn, pnpm, Angular and NestJS applications | Untested |
| Mesh JS-only builds, relative env files and dependency installation from scratch | Untested |

The Stryker test checks generated paths before substituting a small mutation
configuration that controls concurrency, reporting and coverage. Mesh serve uses the generated entrypoints and targets, replacing the
example sources with a loopback fixture. The start test retains its separate
fixture project. All generator dependencies are preinstalled from the lockfile.

## Follow-up gates

- The migration test supplies its own plan. Automatic version discovery
  from a published package and production builds of migrated applications
  remain untested.
- Keep the three OS jobs on the pinned toolchain. After modernization,
  repeat on the oldest and newest Node versions supported by each selected
  Nx release, first with npm integrated workspaces, then separate package
  manager and layout jobs. No newer combination has been verified.

## Checking a fresh npm installation

After building both packages with `npx nx run-many --target=build --all --skip-nx-cache`,
run `npm run test:peers`. Each tarball gets a separate temporary workspace with
only Nx 15.0.4 and TypeScript 4.8.4 requested up front. npm resolves peers
strictly with install scripts disabled. The check validates the installed tree
and actual generator dry-run output. Nx 15 needs npm lockfile format 2.

To investigate another toolchain, switch to the appropriate Node/npm after the
build and supply exact Nx and TypeScript versions, for example
`npm run test:peers -- 24.2.1 5.9.3`. This currently fails at peer resolution.
The command uses live registry resolution, so keep the locked executor and
migration suites as reproducible release gates. See the [compatibility roadmap](modernization.md).
