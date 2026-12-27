# Independent releases

1. Read full history since each plugin's latest reachable stable tag. Use changed product paths to route conventional features (minor), fixes and performance improvements (patch). Block breaking changes pending a reviewed migration and major version plan.
2. Use the locked Nx version executor locally in disposable CI checkouts. Build on Node 18, pack once, and test the same archives on Linux, Windows and macOS. Keep the existing Main and CodeQL gates.
3. Only a successful, current main push may publish. Use npm trusted publishing on a separate runner and create GitHub Releases at the tested SHA. Never push back to main. Use the project-version tags as the release ledger and GitHub Release bodies as independent changelogs.
4. Exercise routing and retries locally, then verify candidate CI on a pull request without publishing credentials.

## Rollout

Merge only after the React and Mesh consumer changes land and the candidate matrix passes. The first push containing this workflow processes all unreleased changes since each stable tag, including earlier merges. On npmjs.com open Settings → Trusted publishing for **both** `@diogovcs/graphql-mesh` and `@diogovcs/stryker-mutator`. Select GitHub Actions, owner `DiogoVCS`, repository `nx-workspace-plugins`, workflow filename `publish.yml` and environment `npm-production`. Before enabling trust, create or verify the GitHub Actions environment named exactly `npm-production` under repository Settings → Environments. Select **Selected branches and tags**, add only a branch rule for `main`, and do not add a tag rule. The environment name must match the workflow and npm settings. No environment secrets are required. Allow Actions to create release tags and GitHub Releases under existing policies. No npm token fallback. Missing trust or insufficient permissions cause a failed run.

The [npm requirements](https://docs.npmjs.com/trusted-publishers/) are Node 22.14+ and npm 11.5.1+. Only the publication stage uses Node 24 and its bundled npm. No dependency installation there. The npm job has OIDC and read access. Only the subsequent GitHub job has contents write permission. No jobs publish from PRs. The upstream Nx listing remains manual.

## History and local check

Run `node tools/release/plan.cjs` and `node --test tools/release/release.test.cjs` after npm ci in a complete checkout with tags. Both commands are offline. Use a disposable checkout for build.cjs, which writes candidate manifests and package changelogs. Set CANDIDATE_DIR to an absolute, nonexistent directory. The locked @jscutlery/semver 2.29.3 executor checks each bump with dryRun and push disabled. skipCommit alone would still create a local tag. The project manifests on main remain development baselines. Stable tags and GitHub Releases record published versions and changelogs. Each tarball includes its release notes and a link to the corresponding release.

Use feat, fix or perf subjects on non-merge commits that touch the relevant package. Keep conventional subjects when squashing. The optional scope is descriptive. A commit touching both plugins can release both. Docs and tests alone do not bump versions. Changes outside packages require a corresponding plugin change to ship. Mark incompatible changes with ! or a BREAKING CHANGE footer. These stop planning until explicitly reviewed and handled in a separate major-release change. The historical Stryker 0.2.7 tag matches npm gitHead but sits off main. Only that exact tag commit is mapped to its reachable sibling after checking identical package trees.

## Failure recovery

The npm job rechecks the current main SHA immediately before each new publish. The GitHub finalizer runs even after partial npm failure, provided the candidate matrix and upstream checks passed. It checks each archive and its npm integrity independently. It may finish an already published package at the original SHA after main advances only if that SHA is still an ancestor of main. Missing or conflicting publications fail the job after other verified releases are processed. It never publishes to npm.

Re-run **failed jobs** on the original run to reuse its artifact ID and SHA-512 manifest. An identical published version is accepted only with matching registry integrity and latest tag. Conflicting bytes, unexpected registry versions, foreign tags, superseded SHAs and failed Main or CodeQL checks stop the pipeline. GitHub release creation targets the tested commit and creates the tag if absent. If an external interruption leaves only a tag, retry the failed job using the original plan. A later full rebuild uses tags as boundaries. After main advances, leave any unpublished changes to the next main run. If the original artifact expired, reconcile partial publication against the original checksums and SHA before proceeding. Never move tags or overwrite a published version.

## Registry visibility

A successful npm command can precede public visibility. The publisher and GitHub finalizer independently check the package listing, exact version and latest endpoint for up to seven minutes, allowing for npm's five-minute cache lifetime. Only registry reads repeat. A rerun requires consistent absence for the full window before it can publish. Any sign of the candidate blocks publication for that attempt, even if a later response is stale. A mismatch or authorization failure stops verification immediately. After a timeout, check the public version and tested SHA-512 before retrying. If both archives are already published, rerun only the GitHub finalizer.

## Stryker 1.0.0 stability milestone

The first stable release adopts the existing 0.3.0 generator and executor
API as the compatibility baseline. It requires the same @nrwl/devkit 15.0.4
peer. Consumers can update their plugin version to 1.0.0 without migrating
configuration. The private Nx 22–24 and Stryker 10 experiment remains separate.

The planner permits this promotion only from the original 0.3.0 tag with
unchanged Stryker sources. The normal candidate, registry and CI checks
still apply. Retry failed jobs on the original run. Once the 1.0.0 tag
exists, ordinary per-plugin planning resumes. Breaking changes still require
separate review.
