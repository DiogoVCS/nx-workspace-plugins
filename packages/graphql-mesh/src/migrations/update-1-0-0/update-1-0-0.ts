import {
  addDependenciesToPackageJson,
  generateFiles,
  GeneratorCallback,
  names,
  offsetFromRoot,
  ProjectConfiguration,
  removeDependenciesFromPackageJson,
  TargetDependencyConfig,
  Tree,
  updateProjectConfiguration,
} from '@nrwl/devkit';
import { getGraphqlMeshProjects } from '../utils/migration-utils';
import * as path from 'path';

const BUILD_DEPENDENCY: TargetDependencyConfig = {
  target: 'build',
  projects: 'self',
};

function dependsOnBuild(dependsOn: (TargetDependencyConfig | string)[]) {
  return dependsOn.some(
    (dependency) =>
      typeof dependency !== 'string' &&
      dependency.target === 'build' &&
      dependency.projects === 'self'
  );
}

function updateServeTarget(projectConfiguration: ProjectConfiguration) {
  const serve = projectConfiguration.targets['serve'];
  const dependsOn = serve.dependsOn ?? [];

  projectConfiguration.targets['serve'] = {
    ...serve,
    dependsOn: dependsOnBuild(dependsOn)
      ? dependsOn
      : [...dependsOn, BUILD_DEPENDENCY],
    options: {
      ...serve.options,
      tsConfigPath: `${projectConfiguration.root}/tsconfig.app.json`,
      rootPath: `${projectConfiguration.root}`,
      mainPath: `${projectConfiguration.root}/src/main.ts`,
    },
  };
}

function updateBuildTarget(projectConfiguration: ProjectConfiguration) {
  const build = projectConfiguration.targets['build'];
  if (!build) {
    return;
  }

  projectConfiguration.targets['build'] = {
    ...build,
    options: {
      ...build.options,
      tsconfigPath: `${projectConfiguration.root}/tsconfig.app.json`,
    },
  };
}

function addStartTarget(projectConfiguration: ProjectConfiguration) {
  if (projectConfiguration.targets['start']) {
    return;
  }

  projectConfiguration.targets['start'] = {
    executor: '@diogovcs/graphql-mesh:start',
    dependsOn: [BUILD_DEPENDENCY],
    options: {
      meshYmlPath: `${projectConfiguration.root}/config`,
      typescriptSupport: true,
    },
  };
}

function updateTestTarget(projectConfiguration: ProjectConfiguration) {
  const test = projectConfiguration.targets['test'];
  if (!test) {
    return;
  }

  const previousJestConfig: string | undefined = test.options?.jestConfig;
  const jestConfig = previousJestConfig
    ? previousJestConfig.replace('jest.config.js', 'jest.config.ts')
    : `${projectConfiguration.root}/jest.config.ts`;

  projectConfiguration.targets['test'] = {
    ...test,
    options: {
      ...test.options,
      jestConfig,
    },
  };
}

/**
 * Removes files that the 1.0.0 templates replace.
 *
 * Uses the Tree (not the real file system), so `nx migrate --dry-run`
 * doesn't change anything on disk.
 */
function removeReplacedFiles(host: Tree, projectRoot: string) {
  [
    // Replaced by tsconfig.app.json.
    'tsconfig.lib.json',
    // Replaced by jest.config.ts.
    'jest.config.js',
    // Babel is no longer used for tests.
    'babel-jest.config.json',
  ]
    .map((file) => `${projectRoot}/${file}`)
    .filter((file) => host.exists(file))
    .forEach((file) => host.delete(file));
}

function templateOptions(
  appName: string,
  projectConfiguration: ProjectConfiguration
) {
  return {
    ...names(appName),
    projectRoot: projectConfiguration.root,
    projectName: appName,
    offsetFromRoot: offsetFromRoot(projectConfiguration.root),
    template: '',
  };
}

function generateRootFiles(
  host: Tree,
  appName: string,
  projectConfiguration: ProjectConfiguration
) {
  generateFiles(
    host,
    path.join(__dirname, './templates/root'),
    projectConfiguration.root,
    templateOptions(appName, projectConfiguration)
  );
}

function generateSrcFiles(
  host: Tree,
  appName: string,
  projectConfiguration: ProjectConfiguration
) {
  generateFiles(
    host,
    path.join(__dirname, './templates/src'),
    projectConfiguration.sourceRoot ?? `${projectConfiguration.root}/src`,
    templateOptions(appName, projectConfiguration)
  );
}

export default function update(host: Tree): GeneratorCallback | undefined {
  const graphqlMeshProjects = getGraphqlMeshProjects(host);
  let migratedAnyProject = false;

  graphqlMeshProjects.forEach(
    (projectConfiguration: ProjectConfiguration, appName: string) => {
      if (
        projectConfiguration.projectType !== 'application' ||
        !projectConfiguration.targets['serve']
      ) {
        return;
      }

      updateServeTarget(projectConfiguration);
      addStartTarget(projectConfiguration);
      updateBuildTarget(projectConfiguration);
      updateTestTarget(projectConfiguration);

      updateProjectConfiguration(host, appName, projectConfiguration);

      removeReplacedFiles(host, projectConfiguration.root);
      generateSrcFiles(host, appName, projectConfiguration);
      generateRootFiles(host, appName, projectConfiguration);

      migratedAnyProject = true;
    }
  );

  if (!migratedAnyProject) {
    return undefined;
  }

  // Version bumps for the @graphql-mesh packages are applied by
  // `nx migrate` from "packageJsonUpdates" in migrations.json.
  removeDependenciesFromPackageJson(
    host,
    [],
    ['@babel/preset-env', '@babel/preset-typescript']
  );

  return addDependenciesToPackageJson(
    host,
    {},
    {
      '@graphql-mesh/plugin-mock': '^0.1.4',
      'ts-node-dev': '^2.0.0',
      'module-alias': '^2.2.2',
    }
  );
}
