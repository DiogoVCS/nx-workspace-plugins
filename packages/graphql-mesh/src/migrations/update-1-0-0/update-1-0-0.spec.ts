import {
  addProjectConfiguration,
  readJson,
  readProjectConfiguration,
  TargetConfiguration,
  Tree,
} from '@nrwl/devkit';
import { createTreeWithEmptyV1Workspace } from '@nrwl/devkit/testing';

import update from './update-1-0-0';

describe('update-1.0.0 migration', () => {
  let tree: Tree;

  /** A graphql-mesh app as the generator created it before 1.0.0. */
  function addOldMeshApp(
    name = 'my-mesh',
    targets: Record<string, TargetConfiguration> = {}
  ) {
    const root = `apps/${name}`;
    addProjectConfiguration(tree, name, {
      root,
      sourceRoot: `${root}/src`,
      projectType: 'application',
      targets: {
        build: {
          executor: '@diogovcs/graphql-mesh:build',
          options: { meshYmlPath: `${root}/config` },
        },
        serve: {
          executor: '@diogovcs/graphql-mesh:serve',
          options: { meshYmlPath: `${root}/config` },
        },
        test: {
          executor: '@nrwl/jest:jest',
          options: { jestConfig: `${root}/jest.config.js` },
        },
        ...targets,
      },
    });
    tree.write(`${root}/tsconfig.lib.json`, '{}');
    tree.write(`${root}/jest.config.js`, 'module.exports = {};');
    tree.write(`${root}/babel-jest.config.json`, '{}');
  }

  beforeEach(() => {
    tree = createTreeWithEmptyV1Workspace();
    tree.write(
      'package.json',
      JSON.stringify({
        name: 'ws',
        devDependencies: {
          '@babel/preset-env': '^7.0.0',
          '@babel/preset-typescript': '^7.0.0',
          jest: '^28.0.0',
        },
      })
    );
  });

  describe('targets', () => {
    it('makes serve depend on build and sets its new options', () => {
      addOldMeshApp();
      tree.delete('apps/my-mesh/tsconfig.lib.json');

      update(tree);

      const { serve } = readProjectConfiguration(tree, 'my-mesh').targets;
      expect(serve.dependsOn).toEqual([{ target: 'build', projects: 'self' }]);
      expect(serve.options).toEqual({
        meshYmlPath: 'apps/my-mesh/config',
        tsConfigPath: 'apps/my-mesh/tsconfig.app.json',
        rootPath: 'apps/my-mesh',
        mainPath: 'apps/my-mesh/src/main.ts',
      });
    });

    it('keeps the existing serve dependencies without adding build twice', () => {
      addOldMeshApp('my-mesh', {
        serve: {
          executor: '@diogovcs/graphql-mesh:serve',
          dependsOn: ['^build', { target: 'build', projects: 'self' }],
        },
      });

      update(tree);

      expect(
        readProjectConfiguration(tree, 'my-mesh').targets.serve.dependsOn
      ).toEqual(['^build', { target: 'build', projects: 'self' }]);
    });

    it('adds a start target', () => {
      addOldMeshApp();

      update(tree);

      expect(readProjectConfiguration(tree, 'my-mesh').targets.start).toEqual({
        executor: '@diogovcs/graphql-mesh:start',
        dependsOn: [{ target: 'build', projects: 'self' }],
        options: {
          meshYmlPath: 'apps/my-mesh/config',
          typescriptSupport: true,
        },
      });
    });

    it('keeps a start target the project already has', () => {
      addOldMeshApp('my-mesh', { start: { executor: 'custom:start' } });

      update(tree);

      expect(readProjectConfiguration(tree, 'my-mesh').targets.start).toEqual({
        executor: 'custom:start',
      });
    });

    it('points build to tsconfig.app.json and keeps its options', () => {
      addOldMeshApp();
      tree.delete('apps/my-mesh/tsconfig.lib.json');

      update(tree);

      expect(
        readProjectConfiguration(tree, 'my-mesh').targets.build.options
      ).toEqual({
        meshYmlPath: 'apps/my-mesh/config',
        rootPath: 'apps/my-mesh',
        outputPath: 'dist/apps/my-mesh',
        tsconfigPath: 'apps/my-mesh/tsconfig.app.json',
      });
    });

    it('points test to jest.config.ts', () => {
      addOldMeshApp();
      tree.delete('apps/my-mesh/jest.config.js');

      update(tree);

      expect(
        readProjectConfiguration(tree, 'my-mesh').targets.test.options
          .jestConfig
      ).toBe('apps/my-mesh/jest.config.ts');
    });

    it('does not add build or test targets the project does not have', () => {
      addProjectConfiguration(tree, 'serve-only', {
        root: 'apps/serve-only',
        sourceRoot: 'apps/serve-only/src',
        projectType: 'application',
        targets: { serve: { executor: '@diogovcs/graphql-mesh:serve' } },
      });

      update(tree);

      const { targets } = readProjectConfiguration(tree, 'serve-only');
      expect(targets.build).toBeUndefined();
      expect(targets.test).toBeUndefined();
    });
  });

  describe('files', () => {
    it('preserves legacy files and their active settings', () => {
      addOldMeshApp();
      update(tree);
      const { build, test, serve } = readProjectConfiguration(
        tree,
        'my-mesh'
      ).targets;
      expect(test.options.jestConfig).toBe('apps/my-mesh/jest.config.js');
      expect(build.options.tsconfigPath).toBe('apps/my-mesh/tsconfig.lib.json');
      expect(serve.options.tsConfigPath).toBe(build.options.tsconfigPath);
      expect(tree.exists('apps/my-mesh/jest.config.ts')).toBe(false);
      expect(tree.exists('apps/my-mesh/babel-jest.config.json')).toBe(true);
      expect(tree.exists('apps/my-mesh/src/main.ts')).toBe(true);
      expect(tree.exists('apps/my-mesh/src/aliases.ts')).toBe(true);
    });

    it('keeps customized files, targets, scripts and shared dependencies on repeated runs', () => {
      addOldMeshApp('api', {
        serve: {
          executor: '@diogovcs/graphql-mesh:serve',
          dependsOn: ['build'],
          options: {
            mainPath: 'custom.ts',
            tsConfigPath: 'custom.json',
            meshYmlPath: 'settings',
          },
        },
        build: {
          executor: '@diogovcs/graphql-mesh:build',
          options: { tsconfigPath: 'build.json', outputPath: 'out' },
        },
        test: {
          executor: '@nrwl/jest:jest',
          options: { jestConfig: 'custom.jest.js' },
        },
      });
      const files = [
        'src/main.ts',
        'src/aliases.ts',
        'jest.config.js',
        'jest.config.ts',
        'babel-jest.config.json',
        'tsconfig.json',
        'tsconfig.app.json',
        'tsconfig.lib.json',
      ];
      for (const file of files)
        tree.write('apps/api/' + file, 'custom ' + file);
      tree.write(
        'package.json',
        JSON.stringify({
          scripts: { 'ts-node-dev': 'custom' },
          dependencies: { 'module-alias': '1.0.0' },
        })
      );
      update(tree);
      const first = tree.read('workspace.json', 'utf-8');
      expect(update(tree)).toBeUndefined();
      expect(tree.read('workspace.json', 'utf-8')).toBe(first);
      for (const file of files)
        expect(tree.read('apps/api/' + file, 'utf-8')).toBe('custom ' + file);
      const { serve, build, test } = readProjectConfiguration(
        tree,
        'api'
      ).targets;
      expect(serve.dependsOn).toEqual(['build']);
      expect(serve.options).toMatchObject({
        mainPath: 'custom.ts',
        tsConfigPath: 'custom.json',
      });
      expect(build.options).toMatchObject({
        tsconfigPath: 'build.json',
        outputPath: 'out',
      });
      expect(test.options.jestConfig).toBe('custom.jest.js');
      expect(readJson(tree, 'package.json')).toMatchObject({
        scripts: { 'ts-node-dev': 'custom' },
        dependencies: { 'module-alias': '1.0.0' },
      });
    });

    it('completes a partial migration without overwriting main or Jest', () => {
      addOldMeshApp();
      tree.delete('apps/my-mesh/jest.config.js');
      tree.write(
        'apps/my-mesh/jest.config.ts',
        'export default {verbose:true}'
      );
      tree.write('apps/my-mesh/src/main.ts', 'custom');
      update(tree);
      expect(tree.read('apps/my-mesh/src/main.ts', 'utf-8')).toBe('custom');
      expect(tree.read('apps/my-mesh/jest.config.ts', 'utf-8')).toBe(
        'export default {verbose:true}'
      );
      expect(
        readProjectConfiguration(tree, 'my-mesh').targets.test.options
          .jestConfig
      ).toBe('apps/my-mesh/jest.config.ts');
    });

    it('uses the project name in the new files', () => {
      addOldMeshApp();
      tree.delete('apps/my-mesh/jest.config.js');

      update(tree);

      expect(tree.read('apps/my-mesh/jest.config.ts', 'utf-8')).toContain(
        "displayName: 'my-mesh'"
      );
      expect(tree.read('apps/my-mesh/src/main.ts', 'utf-8')).toContain(
        'my-mesh GraphiQL'
      );
    });

    it('works when the old files are already gone', () => {
      addOldMeshApp();
      tree.delete('apps/my-mesh/tsconfig.lib.json');
      tree.delete('apps/my-mesh/jest.config.js');
      tree.delete('apps/my-mesh/babel-jest.config.json');

      expect(() => update(tree)).not.toThrow();
      expect(tree.exists('apps/my-mesh/tsconfig.app.json')).toBe(true);
    });
  });

  describe('package.json', () => {
    it('keeps the babel presets and adds the new dev dependencies', () => {
      addOldMeshApp();

      update(tree);

      const { devDependencies } = readJson(tree, 'package.json');
      expect(devDependencies).toHaveProperty('@babel/preset-env');
      expect(devDependencies).toHaveProperty('@babel/preset-typescript');
      expect(devDependencies).toEqual(
        expect.objectContaining({
          jest: '^28.0.0',
          '@graphql-mesh/plugin-mock': '^0.1.4',
          'ts-node-dev': '^2.0.0',
          'module-alias': '^2.2.2',
        })
      );
    });

    it('returns an install task', () => {
      addOldMeshApp();

      expect(update(tree)).toEqual(expect.any(Function));
    });
  });

  describe('projects it leaves alone', () => {
    it('leaves a non-Mesh serve target alone even when build uses Mesh', () => {
      addOldMeshApp('api', { serve: { executor: 'other:serve' } });
      const before = tree.read('workspace.json', 'utf-8');
      expect(update(tree)).toBeUndefined();
      expect(tree.read('workspace.json', 'utf-8')).toBe(before);
      expect(tree.exists('apps/api/src/main.ts')).toBe(false);
    });

    it('skips graphql-mesh libraries', () => {
      addProjectConfiguration(tree, 'mesh-lib', {
        root: 'libs/mesh-lib',
        projectType: 'library',
        targets: { serve: { executor: '@diogovcs/graphql-mesh:serve' } },
      });

      update(tree);

      expect(
        readProjectConfiguration(tree, 'mesh-lib').targets.start
      ).toBeUndefined();
    });

    it('skips graphql-mesh apps without a serve target', () => {
      addProjectConfiguration(tree, 'build-only', {
        root: 'apps/build-only',
        projectType: 'application',
        targets: { build: { executor: '@diogovcs/graphql-mesh:build' } },
      });

      update(tree);

      expect(
        readProjectConfiguration(tree, 'build-only').targets.start
      ).toBeUndefined();
    });

    it('changes nothing when there are no graphql-mesh apps', () => {
      addProjectConfiguration(tree, 'other', {
        root: 'apps/other',
        projectType: 'application',
        targets: { serve: { executor: '@nrwl/node:node' } },
      });
      const packageJsonBefore = tree.read('package.json', 'utf-8');

      expect(update(tree)).toBeUndefined();
      expect(tree.read('package.json', 'utf-8')).toBe(packageJsonBefore);
      expect(
        readProjectConfiguration(tree, 'other').targets.start
      ).toBeUndefined();
    });
  });

  it('migrates every graphql-mesh app', () => {
    addOldMeshApp('mesh-one');
    addOldMeshApp('mesh-two');

    update(tree);

    expect(
      readProjectConfiguration(tree, 'mesh-one').targets.start
    ).toBeDefined();
    expect(
      readProjectConfiguration(tree, 'mesh-two').targets.start
    ).toBeDefined();
  });
});
