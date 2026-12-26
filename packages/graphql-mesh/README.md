# NX Graphql Mesh

[Nx](https://nx.dev) plugin for [GraphQL Mesh](https://www.graphql-mesh.com) integration within a Nx Workspace.

## Setup

### Npm

```shell
npm install -D @diogovcs/graphql-mesh
```

### Yarn

```shell
yarn add -D @diogovcs/graphql-mesh
```

### Pnpm

```shell
pnpm add -D @diogovcs/graphql-mesh
```

### Updating an existing Mesh v0 gateway

Updating the Nx plugin alone leaves the gateway's installed dependencies in
place. Review shared workspace pins first. For projects using the previous
generator defaults, update the following entries in the workspace manifest
and regenerate the lockfile with your existing package manager.

| Package | Previous | Tested update |
| --- | --- | --- |
| @graphql-mesh/cli | 0.82.7 | 0.82.24 |
| graphql | 16.6.0 | 16.15.0 |
| @graphql-mesh/cross-helpers (development) | 0.1.0 | 0.3.3 |
| @graphql-mesh/plugin-mock (development) | ^0.1.4 | 0.1.14 |

The CLI addresses [static file access](https://github.com/advisories/GHSA-j2wh-wrv3-4x4g)
when `serve.staticFiles` is configured. Disable that option until upgraded.
GraphQL addresses [uncontrolled resource consumption](https://github.com/advisories/GHSA-9pv7-vfvm-6vr7).
CLI 0.82.24 and plugin-mock 0.1.14 use the same Mesh utilities 0.43.14
and cross-helpers 0.3.3. Keep the exact versions. Later utilities in this
line pin [vulnerable dset](https://github.com/advisories/GHSA-f6v4-cf5j-vf3w)
and newer mock plugins require different peers.

Check the resolved versions with `npm ls @graphql-mesh/cli graphql @graphql-mesh/cross-helpers @graphql-mesh/plugin-mock`
or your package manager's equivalent. Run `nx build <app> --skip-nx-cache`,
review schema changes and test representative queries against a local
`nx run <app>:start` before redeploying. No migration or regeneration of the
application is required for this dependency update.

### Add to Workspace

```shell
nx generate @diogovcs/graphql-mesh:install [APP_NAME] [...OPTIONS]
```

This command will create a graphql mesh application with the name APP_NAME for the provided options. By default, this
will create a `.meshrc.yml` file that is separated into multiple yaml files. This uses the `yamlinc` project to merge
all the different configurations before build the application (this configuration can be overridden in the options). The
available options allowed when generating an application are the following:

| name             | type      | default | description                                                  |
|------------------|-----------|---------|--------------------------------------------------------------|
| --dryRun         | `boolean` | `false` | run with dry mode                                            |
| --singleMeshFile | `boolean` | `false` | Creates a project with a single `.meshrc` configuration file |
| --directory      | `string`  | `apps`  | Directory where the application will be created at.          |

### Examples

Run with single mesh configuration:

```shell
nx generate @diogovcs/graphql-mesh:install my-graphql-mesh --singleMeshFile
```

Create app on specif folder:

```shell
nx generate @diogovcs/graphql-mesh:install my-graphql-mesh --directory=api-gateways
```

## Build

The build executor can take optional parameters as the location of the main `.meshrc.yml` folder and a boolean flagging
if the build should use the `yamlinc` to build the full `.mesrc.yml` configuration or not.

Here it is an example a build executor configuration:

```json
{
  "build": {
    "executor": "@diogovcs/graphql-mesh:build",
    "options": {
      "meshYmlPath": "apps/api-gateway/config",
      "singleMeshFile": false
    }
  }
}
```

### Options

| name              | type      | default | description                                                                                                                                          |
|-------------------|-----------|---------|------------------------------------------------------------------------------------------------------------------------------------------------------|
| meshYmlPath       | `string`  | `false` | Path to the `.meshrc.yml` file.                                                                                                                      |
| singleMeshFile    | `boolean` | `false` | Creates a project with a single `.meshrc` configuration file                                                                                         |
| envFile           | `string`  | -       | Path to the `.env` file where the environment variables are located. Defaults to do not use environment files.                                       |
| fileType          | `json`    | `ts`    | `ts` Type of file.                                                                                                                                   |
| outputPath        | `string`  |         | Path to where the built files will be placed.                                                                                                        |
| rootPath          | `string`  |         | Root path of the application.                                                                                                                        |
| tsconfigPath      | `string`  |         | Path to where the tsconfig file is located.                                                                                                          |
| typescriptSupport | `boolean` | `true`  | Either if typescript should be provided to transpile files. IF only using Javascript files, turn this to false, because it will decrease build time. |

When using the `singleMeshFile` configuration with `false`, the compiled `.meshrc.yml` will be created under
the `.compiled` folder.

## Serve

Use `nx serve <app>` during development and `nx run <app>:start` in production.
The generated serve target builds first. For both split and single YAML, build
writes the resolved configuration under `dist/<meshYmlPath>`. Keep the build
and serve values of `meshYmlPath` in sync. The generated server uses `PORT`
when set and defaults to 4000.

Upgrading the plugin leaves existing entrypoints untouched. If an earlier
generated `src/main.ts` searches for configuration under `src`, use
`process.env.NX_GRAPHQL_MESH_CONFIG_DIR` (set by the serve executor) for
both the `dir` passed to `findAndParseConfig` and the `baseDir` passed to
`serveMesh`. Set `process.exitCode = 1` when catching startup errors so Nx
reports failure. Preserve any custom startup logic.

Example serve target:

```json
{
  "serve": {
    "executor": "@diogovcs/graphql-mesh:serve",
    "dependsOn": ["build"],
    "options": {
      "meshYmlPath": "apps/api-gateway/config",
      "rootPath": "apps/api-gateway",
      "tsConfigPath": "apps/api-gateway/tsconfig.app.json",
      "mainPath": "apps/api-gateway/src/main.ts"
    }
  }
}
```

### Options

| name         | type     | default                   | description                                                                                                    |
|--------------|----------|---------------------------|----------------------------------------------------------------------------------------------------------------|
| meshYmlPath  | `string` | `false`                   | Path to the `.meshrc.yml` file.                                                                                |
| envFile      | `string` | -                         | Path to the `.env` file where the environment variables are located. Defaults to do not use environment files. |
| tsConfigPath | `string` | Graphql Mesh default port | Path to the `tsconfig.json` file.                                                                              |
| mainPath     | `string` | Graphql Mesh default port | Path to the `main.ts` file.                                                                                    |
| rootPath     | `string` | Graphql Mesh default port | Root folder of the project.                                                                                    |

## Start

Triggers the mesh start command. Should be used for production:

```json
{
  "serve": {
    "executor": "@diogovcs/graphql-mesh:start",
    "options": {
      "meshYmlPath": "apps/api-gateway/config"
    }
  }
}
```

### Options

| name              | type      | default | description                                                                                                                                          |
|-------------------|-----------|---------|------------------------------------------------------------------------------------------------------------------------------------------------------|
| meshYmlPath       | `string`  | `false` | Path to the `.meshrc.yml` file.                                                                                                                      |
| envFile           | `string`  | -       | Path to the `.env` file where the environment variables are located. Defaults to do not use environment files.                                       |
| typescriptSupport | `boolean` | `true`  | Either if typescript should be provided to transpile files. IF only using Javascript files, turn this to false, because it will decrease build time. |

## Migrating existing applications to 1.0.0

Review the generated migrations.json before running `nx migrate --run-migrations`.
The Mesh migration fills in missing options and files for applications with
a Mesh serve target. It keeps existing entry points, Jest and TypeScript
configuration, Babel presets and custom scripts. If a project uses
tsconfig.lib.json and has no tsconfig.app.json, it keeps using the library
config. Review its output directory before building.

Check shared GraphQL and Mesh package versions separately. The migration
does not pin them across the workspace. It adds missing development tools
for serving the gateway and leaves existing versions in place.
