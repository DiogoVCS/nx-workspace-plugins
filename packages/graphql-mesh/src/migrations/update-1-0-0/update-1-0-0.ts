import {
  addDependenciesToPackageJson,
  generateFiles,
  GeneratorCallback,
  joinPathFragments,
  offsetFromRoot,
  ProjectConfiguration,
  readJson,
  Tree,
  updateJson,
  updateProjectConfiguration,
} from '@nrwl/devkit';
import { getGraphqlMeshProjects } from '../utils/migration-utils';
import * as path from 'path';

function migrateApp(host: Tree, name: string, project: ProjectConfiguration) {
  const { root, targets } = project;
  const source = project.sourceRoot ?? joinPathFragments(root, 'src');
  const { serve, build, test } = targets;
  const meshBuild = build?.executor === '@diogovcs/graphql-mesh:build';
  const before = JSON.stringify(targets);
  const appConfig = joinPathFragments(root, 'tsconfig.app.json');
  const libConfig = joinPathFragments(root, 'tsconfig.lib.json');
  const tsconfig =
    host.exists(libConfig) && !host.exists(appConfig) ? libConfig : appConfig;
  const meshYmlPath =
    serve.options?.meshYmlPath ??
    (meshBuild ? build.options?.meshYmlPath : undefined) ??
    joinPathFragments(root, 'config');

  serve.options ??= {};
  serve.options.meshYmlPath ??= meshYmlPath;
  serve.options.tsConfigPath ??= tsconfig;
  serve.options.rootPath ??= root;
  serve.options.mainPath ??= joinPathFragments(source, 'main.ts');
  if (meshBuild) {
    build.options ??= {};
    build.options.meshYmlPath ??= meshYmlPath;
    build.options.rootPath ??= root;
    build.options.outputPath ??= joinPathFragments('dist', root);
    build.options.tsconfigPath ??= tsconfig;
    const dependencies = serve.dependsOn ?? [];
    if (
      !dependencies.some((dep) =>
        typeof dep === 'string'
          ? dep === 'build'
          : dep.target === 'build' && dep.projects === 'self'
      )
    ) {
      serve.dependsOn = [
        ...dependencies,
        { target: 'build', projects: 'self' },
      ];
    }
    targets.start ??= {
      executor: '@diogovcs/graphql-mesh:start',
      dependsOn: [{ target: 'build', projects: 'self' }],
      options: {
        meshYmlPath: build.options.meshYmlPath,
        typescriptSupport: build.options.typescriptSupport ?? true,
      },
    };
  }

  const js = joinPathFragments(root, 'jest.config.js');
  const ts = joinPathFragments(root, 'jest.config.ts');
  const jest = test?.executor === '@nrwl/jest:jest';
  if (jest) {
    test.options ??= {};
    const current = test.options.jestConfig;
    if (!current || (current === js && !host.exists(js))) {
      test.options.jestConfig = host.exists(js) ? js : ts;
    }
  }
  if (JSON.stringify(targets) !== before)
    updateProjectConfiguration(host, name, project);

  // Nx 15 generateFiles writes every template unconditionally. Restrict its
  // writes to missing files, including changes staged earlier in this Tree.
  const missing: Tree = Object.create(host);
  missing.write = (file, content) => {
    const dest = joinPathFragments(file);
    if (host.exists(dest)) return;
    if (
      dest === ts &&
      (!jest || test.options.jestConfig !== ts || host.exists(js))
    )
      return;
    if (dest === appConfig && tsconfig === libConfig) return;
    host.write(dest, content);
  };
  const options = {
    projectName: name,
    projectRoot: root,
    offsetFromRoot: offsetFromRoot(root),
    sourceOffset: offsetFromRoot(source),
    meshYmlPath,
    tsconfigName: path.basename(tsconfig),
    hasSpec: host.exists(joinPathFragments(root, 'tsconfig.spec.json')),
  };
  generateFiles(missing, path.join(__dirname, 'templates/root'), root, options);
  if (
    serve.options.mainPath === joinPathFragments(source, 'main.ts') &&
    !host.exists(serve.options.mainPath)
  ) {
    generateFiles(
      missing,
      path.join(__dirname, 'templates/src'),
      source,
      options
    );
  }
}

export default function update(host: Tree): GeneratorCallback | undefined {
  let migrated = false;
  for (const [name, project] of getGraphqlMeshProjects(host)) {
    if (
      project.projectType !== 'application' ||
      project.targets.serve?.executor !== '@diogovcs/graphql-mesh:serve'
    )
      continue;
    migrateApp(host, name, project);
    migrated = true;
  }
  if (!migrated) return;

  const pkg = readJson(host, 'package.json');
  if (pkg.scripts?.['ts-node-dev'] === undefined) {
    updateJson(host, 'package.json', (value) => ({
      ...value,
      scripts: { ...value.scripts, 'ts-node-dev': 'ts-node-dev' },
    }));
  }
  const required = {
    '@graphql-mesh/plugin-mock': '^0.1.4',
    'ts-node-dev': '^2.0.0',
    'module-alias': '^2.2.2',
  };
  const missing = Object.fromEntries(
    Object.entries(required).filter(
      ([name]) =>
        !pkg.dependencies?.[name] &&
        !pkg.devDependencies?.[name] &&
        !pkg.optionalDependencies?.[name] &&
        !pkg.peerDependencies?.[name]
    )
  );
  if (Object.keys(missing).length)
    return addDependenciesToPackageJson(host, {}, missing);
}
