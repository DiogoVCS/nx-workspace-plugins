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

      update(tree);

      expect(
        readProjectConfiguration(tree, 'my-mesh').targets.build.options
      ).toEqual({
        meshYmlPath: 'apps/my-mesh/config',
        tsconfigPath: 'apps/my-mesh/tsconfig.app.json',
      });
    });

    it('points test to jest.config.ts', () => {
      addOldMeshApp();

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
    it('replaces tsconfig.lib.json, jest.config.js and the babel config', () => {
      addOldMeshApp();

      update(tree);

      expect(tree.exists('apps/my-mesh/tsconfig.lib.json')).toBe(false);
      expect(tree.exists('apps/my-mesh/jest.config.js')).toBe(false);
      expect(tree.exists('apps/my-mesh/babel-jest.config.json')).toBe(false);
      expect(tree.exists('apps/my-mesh/tsconfig.app.json')).toBe(true);
      expect(tree.exists('apps/my-mesh/tsconfig.json')).toBe(true);
      expect(tree.exists('apps/my-mesh/jest.config.ts')).toBe(true);
      expect(tree.exists('apps/my-mesh/src/main.ts')).toBe(true);
      expect(tree.exists('apps/my-mesh/src/aliases.ts')).toBe(true);
    });

    it('uses the project name in the new files', () => {
      addOldMeshApp();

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
    it('removes the babel presets and adds the new dev dependencies', () => {
      addOldMeshApp();

      update(tree);

      const { devDependencies } = readJson(tree, 'package.json');
      expect(devDependencies).not.toHaveProperty('@babel/preset-env');
      expect(devDependencies).not.toHaveProperty('@babel/preset-typescript');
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
