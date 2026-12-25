# Installed plugin tests

Use Node 18.20.8 and npm 10.8.2. From the repository root run

```sh
npm ci
npx nx run-many --target=e2e --all --parallel=1 --skip-nx-cache
```

For one plugin run `npx nx e2e graphql-mesh-e2e --skip-nx-cache` or
`npx nx e2e stryker-mutator-e2e --skip-nx-cache`.

Nx builds each dependency first. Each test creates a temporary integrated
workspace with spaces in its path, installs the locked consumer toolchain,
packs the plugin from dist, and installs the tarball offline. The consumer
uses legacy peer resolution and explicitly supplies build tools and runners.
This tests the installed entry points with those dependencies present.
It does not prove that installing the plugin alone supplies every dependency.
The first npm ci in each workspace may need registry access.

## Coverage on Nx 15.0.4

| Scenario | Linux with npm |
| --- | --- |
| Stryker generator, default preset, two nested projects and target paths | Passed |
| Angular, NestJS and Node generator output and invalid preset rejection | Passed (configuration only) |
| Real Jest runner with TS-only and JS-only Jest configs | Passed |
| File override, incremental output, killed and surviving mutants, threshold failure, cleanup after both outcomes, missing config | Passed |
| Mesh generator default and single-file mode with directory and tags | Dry run only |
| Single-file Mesh build with local JSON Schema, TypeScript artifacts, compiled copy, invalid YAML | Passed |
| Mesh build with absolute env file, start and GraphQL query against a loopback HTTP source | Passed |
| Windows and macOS | CI jobs configured, pending verification |
| Package-based workspaces, Yarn, pnpm, Angular and NestJS applications | Untested |
| Mesh split YAML execution, JS-only builds, serve, relative env files and full generator installation | Untested, coordinate against #21 |

The Stryker test checks generated paths before substituting a small mutation
configuration that controls concurrency, reporting and coverage. The Mesh
build uses a fixture project independently of the generator preview.

## Follow-up gates

- After #22, leave jest.config.ts in place when writing jest.config.js in
  the JS-only scenario and assert the original bytes survive both outcomes.
  On the baseline the executor overwrites and removes that file.
- Mesh migration is blocked. Compare the built package's nx-migrations
  metadata with `npm pack ./dist/packages/graphql-mesh --dry-run`.
  The advertised migrations.json is missing. Before shipping it, exercise
  migration on a disposable project with custom main.ts, Jest and TypeScript
  settings and check that user changes survive.
- Keep the three OS jobs on the pinned toolchain. After modernization,
  repeat on the oldest and newest Node versions supported by each selected
  Nx release, first with npm integrated workspaces, then separate package
  manager and layout jobs. No newer combination has been verified.
