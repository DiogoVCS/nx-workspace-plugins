# Isolated Mesh v2 experiment

Feasibility only. This is a private fixture package and does not
change the published Mesh generator, migration or executors. Run from
`spikes/mesh-v2` with Node 24.22.3 and npm 11.19.1.

```sh
npm ci --prefix proof/tools --ignore-scripts --strict-peer-deps
node --test proof/guard.test.cjs
node proof/pack.cjs plugin.tgz
node proof/run.cjs gateway16 plugin.tgz project
node proof/run.cjs gateway16 plugin.tgz package
node proof/run.cjs compose17
```

Pack once on Linux to a new filename. The packer and each installed
consumer check SHA-512 against the gateway16 lock before npm installation.
The guard rejects altered bytes. Every run creates a temporary directory
with spaces, uses locked npm 11.19.1 for strict ci and npm ls --all, then
removes the directory even on failure. Do not run the inner test directly.

## Scope of the CI experiment

The read-only PR workflow passes one artifact by ID to all consumers.
It schedules both layouts on Linux, macOS and Windows at Node 24.22.3,
plus Linux package runs on 22.23.5 and 26.15.1. These versions intersect
[Nx 24](https://nx.dev/docs/technologies/node/introduction) and the
[Compose CLI](https://registry.npmjs.org/@graphql-mesh/compose-cli/2.0.3)
and [Hive](https://registry.npmjs.org/@graphql-hive/gateway/3.5.0) engines.
Although Compose and Hive list Node >=22.18, the locked Hive core 0.26.1,
render-laboratory 0.4.0 and yoga 0.52.2 require >=22.23.5. The consumer
uses --engine-strict to catch incompatible transitive changes.
Only Nx 24.2.1 with npm is in scope. Nx 22/23, pnpm, Yarn, and production
support decisions need separate evidence. The project jobs additionally
test GraphQL 17 composition outside Nx, without installing the adapter.

Both layouts start with the installed generator writing project.json.
The package fixture then transfers its targets to package.json under nx,
registers apps/* as npm workspaces and removes project.json before any
target runs. This checks package-based execution, not generation into an
existing package or an install with nested dependencies.

On POSIX project runs the test sends SIGTERM to Hive. Windows force-kills
a process on process.kill, so Windows and package runs use a test preload
scoped to the Hive executable. A stop file triggers the Node SIGTERM event
inside Hive. This exercises its shutdown handlers without testing OS signal
delivery. Both paths require the shutdown log, Nx exit zero and port reuse.
The timeout fallback targets only the spawned command tree and fails the run.

## Execution boundary

- The [migration guide](https://graphql-mesh.dev/v2/guides/migration/from-v0-v1)
  maps handlers to subgraphs. [Compose](https://graphql-mesh.dev/v2/compose)
  owns SDL generation. [Hive Gateway](https://graphql-mesh.dev/v2/serve/hive-gateway)
  serves the resulting artifact as a separate process.
- The first fixture packs the local adapter and installs it via a locked
  file dependency. Nx and Devkit are 24.2.1, TypeScript is 5.9.3. The test
  runs `nx g @lab/mesh-v2:gateway catalog`, then `nx run catalog:emit`,
  `nx run catalog:compose` and `nx run catalog:serve --output-style=stream`.
  Commands use the consumer's own package binaries without shell expansion.
  Set BOOKS_URL, AUTHORS_URL and GATEWAY_PORT for an independent run. The
  test sets these to temporary loopback endpoints. No registry credentials.
- In apps/catalog, emit calls `mesh-compose -c mesh.config.ts --subgraph Books -o <staging-file>`.
  Compose calls the same CLI without the subgraph option. The generated
  files are generated/books.graphql and generated/supergraph.graphql.
  Each target declares its file as an output. Staging plus rename preserves
  the previous graph on failed composition. A content marker detects edits
  before replacement or serving. This is an editing guard, not an artifact
  signature or a concurrent-writer lock.
- Serve runs `hive-gateway supergraph <absolute-supergraph-file> --host 127.0.0.1 --port <port>`.
  It has no build dependency or cached result. Stream logs so the test sees
  readiness before exit. Host the CLI separately from application code.
  For production, supervise shutdown and prove deployment health and draining
  before replacing a custom server. Do not serve a stale graph after a failed
  build. The spike keeps the previous artifact for rollback.
- All targets disable caching. Introspection is live, and endpoints are
  embedded in SDL. A future cacheable build requires pinned GraphQL SDL,
  OpenAPI and referenced schemas, tool lock, config, authored SDL, transforms
  and nonsecret endpoint identity as inputs. Keep credentials out of generated
  SDL, caches and logs. Never cache live introspection solely by URL.

## What was installed

The [GraphQL HTTP loader](https://graphql-mesh.dev/v2/protocols/graphql)
comes from @graphql-mesh/compose-cli 2.0.3. OpenAPI uses @omnigraph/openapi
0.113.3. Both require Node >=22.18 and declare GraphQL 16/17. The runtime
uses @graphql-hive/gateway 3.5.0, @graphql-mesh/transport-connect 0.14.3 and
@graphql-mesh/transport-http 2.0.10. The gateway declares ^16.9 or ^17.
Top-level declarations were insufficient to predict strict installation.

1. Both fresh trees initially failed resolution. @graphql-mesh/plugin-response-cache
   0.108.2 depends on Hive logger 2, while @envelop/response-cache 10.0.2
   requires logger ^1.1.1. The fixture declares the latter cache and
   @graphql-hive/logger 1.2.0 at root, letting npm install 2.0.0 under
   dependents that request it. No ignored peers or overrides. This is a
   fixture-specific placement experiment. Validate actual cache behavior
   and seek upstream alignment before generating these pins for users.
2. With those pins the GraphQL 16.15.0 npm tree resolved. GraphQL 17.1.0
   still failed strict gateway installation. Gateway runtime 3.3.0 pulls
   @graphql-yoga/plugin-apollo-usage-report 1.2.1, which depends on
   [@apollo/utils.usagereporting 2.1.0](https://registry.npmjs.org/@apollo%2futils.usagereporting/2.1.0)
   with GraphQL 14/15/16 peers. Reproduced in a temporary copy of the
   gateway16 manifest and lock with plugin.tgz alongside them. Change only
   the manifest GraphQL version to 17.1.0, then run `npm install --strict-peer-deps --package-lock-only`.
3. The independent 17.1.0 fixture strictly installs only the two composition
   packages and GraphQL. It runs both CLI modes and parses the two artifacts.
   It makes no claim about gateway serving, the Nx adapter or SDK on 17.

## Migration decision record

| v0 contract | Decision for a separate major | Validation before cutover |
| --- | --- | --- |
| Single .meshrc or split YAML, includes, directory, tags | Keep files and legacy targets intact. Generate a parallel named project only after an opt-in preview. | Resolve include paths relative to their original files, detect cycles and unsupported sections. Compare both layouts. No YAML importer in this proof. |
| JSON Schema handler, request samples and mutations | Inventory as operations. Trial the JSON Schema loader independently or translate reviewed operations to Connect. | The local OpenAPI GET is a different source. Verify input coercion, errors, headers and mutations before mapping v0 examples. |
| GraphQL HTTP and REST | Use subgraph loaders and explicit transport packages. Author joins with @resolveTo where appropriate. | This example reads Book.authorId to fetch Query.author. Add auth, batch, pagination, failure and partial-result fixtures. |
| Mocks, naming convention, transforms, custom resolvers | Review individually. Map schema changes into SDL or composition transforms. Move request-time behavior to tested gateway plugins or additional resolvers. | Compare printed public schema, resolver behavior, context and execution order. Block automatic conversion of unknown hooks. |
| Custom main.ts, environment files, aliases and server options | Retain the existing entrypoint. Supply an optional new gateway configuration or deploy the standalone CLI separately. | Test TLS, CORS, middleware, subscriptions, health, port and env precedence. This proof uses inherited environment variables only. |
| Generated .mesh TS or JS, SDK, documents, persisted operations | The supergraph replaces the gateway deployment artifact only. No drop-in SDK replacement. | Build a separate generated client or local-execution fixture. Compile consumer imports and compare typed operations, results and persisted IDs. |
| Project-specific Jest, TS, build paths and shared dependencies | Never rewrite during discovery. Require explicit owner approval for edits and removal. | Byte-compare customized projects, partially migrated projects and untouched neighbors. |

1. Snapshot the legacy commit, Node version, lock, artifacts and production
   routing. Preserve published Mesh 1.1.3 on its original Nx line. Do not
   install conflicting peer lines into one application.
2. In a separate workspace, list migrated, blocked and manual features.
   Present the proposed files and targets before writing. Compare old and new
   workspaces on local fixtures and replay representative operations against
   a shadow endpoint. Keep the generated, maintained-copy and fully authored
   modes explicit. Never regenerate into maintained SDL.
3. Before a major, test one immutable versioned archive on each supported
   Nx/Node intersection, OS, layout and package manager. Require strict
   installs, migration and rollback tests, build, lint, unit, installed E2E,
   CodeQL and approval of the breaking change. Keep GraphQL 17 runtime out
   until the strict tree and the same gateway tests pass. Keep all existing
   release gates and main-only credentials.
4. Roll out by switching traffic only after schema and operation comparison.
   Roll back by routing to the previous running gateway, restoring the
   snapshot and reinstalling the legacy lock. Never delete user-owned files
   or unpublish previous versions.

## Audit snapshot

The strict gateway16 consumer reported zero production advisories with
`npm audit --omit=dev` and four low entries in the full audit. These are
minimatch ([GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w)),
Nx, Devkit and the adapter's dependency path. The isolated compose17 tree
reported zero. These are time-specific findings from these locks, not a
security guarantee or a comparison of equivalent gateway features.

## Observed Linux results

With the same archive on Linux, the project and package layouts passed
on Node 24.22.3. The package layout also passed on 22.23.5 and 26.15.1.
The 22.18.0 probe produced engine warnings despite completing the queries,
so it is excluded. The separate GraphQL 17 composition run passed on
24.22.3. Windows and macOS require independent workflow results.

The locked GraphQL 16 consumer tests three composition paths. The emitted Books schema uses Connect v0.4.
The first query used the loader, the second a [maintained copy](https://graphql-mesh.dev/v2/paths/generate-then-edit)
under BOOKS_MODE=authored, and the third a [hand-written](https://graphql-mesh.dev/v2/paths/hand-write)
Connect subgraph in proof/hand.graphql with a different field, featured.
Each combined that source with the live Authors GraphQL server and a
hand-owned extensions.graphql using @resolveTo.

```graphql
{ book { title author { id name } } }
# Hand-written path
{ book: featured { title author { id name } } }
```

```json
{"data":{"book":{"title":"Engines","author":{"id":"42","name":"Ada"}}}}
```

Each query made one REST call and passed its authorId to the GraphQL
resolver. SIGTERM to the observed Hive CLI child produced a successful
server shutdown, Nx exit 0 and immediate port reuse. Existing directories
and repeat generation, missing config, missing graph, invalid maintained
SDL and an edited generated output all returned exit 1. The failed compose
kept the last valid graph. These local tests do not cover simultaneous
writers, OS-specific process trees, production process managers or
interrupting Nx itself. The ephemeral port probe releases its socket before
CLI startup, so concurrent port allocation still needs CI stress testing.
