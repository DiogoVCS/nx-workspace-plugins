import { createTreeWithEmptyV1Workspace } from '@nrwl/devkit/testing';
import {
  addDependenciesToPackageJson,
  readJson,
  readProjectConfiguration,
  Tree,
} from '@nrwl/devkit';

import generator from './generator';

jest.mock('@nrwl/devkit', () => ({
  ...jest.requireActual('@nrwl/devkit'),
  addDependenciesToPackageJson: jest.fn(),
}));

const mockedAddDependenciesToPackageJson = jest.mocked(
  addDependenciesToPackageJson
);

describe('graphql-mesh generator', () => {
  let tree: Tree;
  let installTask: jest.Mock;

  beforeEach(() => {
    jest.resetAllMocks();
    installTask = jest.fn();
    mockedAddDependenciesToPackageJson.mockReturnValue(installTask);
    tree = createTreeWithEmptyV1Workspace();
  });

  describe('project configuration', () => {
    it('adds an application project under apps/', async () => {
      await generator(tree, { name: 'my-mesh' });

      const config = readProjectConfiguration(tree, 'my-mesh');
      expect(config.root).toBe('apps/my-mesh');
      expect(config.sourceRoot).toBe('apps/my-mesh/src');
      expect(config.projectType).toBe('application');
    });

    it('adds build, test, serve, start and lint targets', async () => {
      await generator(tree, { name: 'my-mesh' });

      const { targets } = readProjectConfiguration(tree, 'my-mesh');
      expect(targets.build).toEqual({
        executor: '@diogovcs/graphql-mesh:build',
        options: {
          meshYmlPath: 'apps/my-mesh/config',
          singleMeshFile: undefined,
          outputPath: 'dist/apps/my-mesh',
          rootPath: 'apps/my-mesh',
          tsconfigPath: 'apps/my-mesh/tsconfig.app.json',
          typescriptSupport: true,
        },
      });
      expect(targets.serve.executor).toBe('@diogovcs/graphql-mesh:serve');
      expect(targets.serve.options).toEqual({
        meshYmlPath: 'apps/my-mesh/config',
        tsConfigPath: 'apps/my-mesh/tsconfig.app.json',
        rootPath: 'apps/my-mesh',
        mainPath: 'apps/my-mesh/src/main.ts',
      });
      expect(targets.start.executor).toBe('@diogovcs/graphql-mesh:start');
      expect(targets.start.options).toEqual({
        meshYmlPath: 'apps/my-mesh/config',
        typescriptSupport: true,
      });
      expect(targets.test.options.jestConfig).toBe(
        'apps/my-mesh/jest.config.ts'
      );
      expect(targets.lint.options.lintFilePatterns).toEqual([
        'apps/my-mesh/**/*.ts',
      ]);
    });

    it('makes test, serve and start depend on build', async () => {
      await generator(tree, { name: 'my-mesh' });

      const { targets } = readProjectConfiguration(tree, 'my-mesh');
      ['test', 'serve', 'start'].forEach((target) =>
        expect(targets[target].dependsOn).toEqual([
          { target: 'build', projects: 'self' },
        ])
      );
    });

    it('turns the name into kebab case', async () => {
      await generator(tree, { name: 'MyMesh' });

      expect(readProjectConfiguration(tree, 'my-mesh').root).toBe(
        'apps/my-mesh'
      );
    });

    it('adds the tags it is given', async () => {
      await generator(tree, { name: 'my-mesh', tags: 'scope:api, type:app' });

      expect(readProjectConfiguration(tree, 'my-mesh').tags).toEqual([
        'scope:api',
        'type:app',
      ]);
    });

    it('adds no tags by default', async () => {
      await generator(tree, { name: 'my-mesh' });

      expect(readProjectConfiguration(tree, 'my-mesh').tags).toEqual([]);
    });
  });

  describe('--directory', () => {
    it('places the project in the directory and prefixes its name', async () => {
      await generator(tree, { name: 'my-mesh', directory: 'team/api' });

      const config = readProjectConfiguration(tree, 'team-api-my-mesh');
      expect(config.root).toBe('apps/team/api/my-mesh');
      expect(tree.exists('apps/team/api/my-mesh/src/index.ts')).toBe(true);
    });

    it('uses the project name only once in the generated files', async () => {
      await generator(tree, { name: 'my-mesh', directory: 'team/api' });

      const jestConfig = tree.read(
        'apps/team/api/my-mesh/jest.config.ts',
        'utf-8'
      );
      expect(jestConfig).toContain("displayName: 'team-api-my-mesh'");
      expect(jestConfig).toContain("preset: '../../../../jest.preset.js'");
    });
  });

  describe('files', () => {
    const appFiles = [
      '.eslintrc.json',
      'config/.meshrc.yml',
      'jest.config.ts',
      'tsconfig.json',
      'tsconfig.app.json',
      'tsconfig.spec.json',
      'src/main.ts',
      'src/index.ts',
      'src/aliases.ts',
      'tests/artifacts.test.ts',
    ];

    it.each([false, true])(
      'serves the built configuration and reports startup failures (singleMeshFile: %s)',
      async (singleMeshFile) => {
        await generator(tree, {
          name: 'api',
          directory: 'team',
          singleMeshFile,
        });
        const { targets } = readProjectConfiguration(tree, 'team-api');
        const main = tree.read(targets.serve.options.mainPath, 'utf-8');
        expect(main).toContain('dist/' + targets.build.options.meshYmlPath);
        expect(main).toContain('process.env.NX_GRAPHQL_MESH_CONFIG_DIR');
        expect(main).toContain('dir: baseDir');
        expect(main).toContain('process.exitCode = 1');
      }
    );

    it('creates the app files', async () => {
      await generator(tree, { name: 'my-mesh' });

      appFiles.forEach((file) =>
        expect([file, tree.exists(`apps/my-mesh/${file}`)]).toEqual([
          file,
          true,
        ])
      );
    });

    it('creates the tsconfig files that the build target and specs use', async () => {
      await generator(tree, { name: 'my-mesh' });

      const tsconfig = readJson(tree, 'apps/my-mesh/tsconfig.json');
      expect(tsconfig.extends).toBe('../../tsconfig.base.json');
      expect(readJson(tree, 'apps/my-mesh/tsconfig.app.json').extends).toBe(
        './tsconfig.json'
      );
      expect(readJson(tree, 'apps/my-mesh/tsconfig.spec.json').extends).toBe(
        './tsconfig.json'
      );
    });

    it('fills in every template value', async () => {
      await generator(tree, { name: 'my-mesh', directory: 'team' });

      tree
        .listChanges()
        .filter((change) => change.content)
        .forEach((change) =>
          expect([change.path, change.content.toString()]).not.toEqual([
            change.path,
            expect.stringContaining('<%'),
          ])
        );
    });

    it.each([
      [undefined, '../.compiled'],
      [false, '../.compiled'],
      [true, '../config'],
    ])(
      'points the example test to the right mesh folder (singleMeshFile: %s)',
      async (singleMeshFile, meshDir) => {
        await generator(tree, { name: 'my-mesh', singleMeshFile });

        const exampleTest = tree.read(
          'apps/my-mesh/tests/json-schema-example.test.ts',
          'utf-8'
        );
        expect(exampleTest).toContain(`dir: join(__dirname, '${meshDir}')`);
      }
    );

    it('adds the split .meshrc.yml files by default', async () => {
      await generator(tree, { name: 'my-mesh' });

      expect(tree.exists('apps/my-mesh/config/apis/fake-api-1.yml')).toBe(true);
      expect(tree.exists('apps/my-mesh/config/apis/fake-api-2.yml')).toBe(true);
    });

    it('does not add the split files with --singleMeshFile', async () => {
      await generator(tree, { name: 'my-mesh', singleMeshFile: true });

      expect(tree.exists('apps/my-mesh/config/.meshrc.yml')).toBe(true);
      expect(tree.exists('apps/my-mesh/config/apis/fake-api-1.yml')).toBe(
        false
      );
    });
  });

  describe('root jest files', () => {
    it('adds jest.config.js and jest.preset.js at the workspace root when missing', async () => {
      tree.delete('jest.config.js');
      tree.delete('jest.config.ts');
      tree.delete('jest.preset.js');

      await generator(tree, { name: 'my-mesh' });

      expect(tree.read('jest.config.js', 'utf-8')).toContain(
        'getJestProjects()'
      );
      expect(tree.read('jest.preset.js', 'utf-8')).toContain(
        "require('@nrwl/jest/preset')"
      );
    });

    it('never writes files outside the workspace', async () => {
      await generator(tree, { name: 'my-mesh', directory: 'team' });

      tree
        .listChanges()
        .forEach((change) => expect(change.path).not.toMatch(/^\.\.?\//));
    });

    it('keeps the workspace jest files that already exist', async () => {
      tree.write('jest.config.js', 'EXISTING CONFIG');
      tree.write('jest.preset.js', 'EXISTING PRESET');

      await generator(tree, { name: 'my-mesh' });

      expect(tree.read('jest.config.js', 'utf-8')).toBe('EXISTING CONFIG');
      expect(tree.read('jest.preset.js', 'utf-8')).toBe('EXISTING PRESET');
    });

    it('does not add jest.config.js when the workspace has jest.config.ts', async () => {
      tree.delete('jest.config.js');
      tree.write('jest.config.ts', 'export default {};');

      await generator(tree, { name: 'my-mesh' });

      expect(tree.exists('jest.config.js')).toBe(false);
    });
  });

  describe('lint', () => {
    it('adds an .eslintrc.json that extends the root config', async () => {
      await generator(tree, { name: 'my-mesh', directory: 'team' });

      const eslintrc = readJson(tree, 'apps/team/my-mesh/.eslintrc.json');
      expect(eslintrc.extends).toEqual(['../../../.eslintrc.json']);
      // The root config ignores everything; the app has to opt back in.
      expect(eslintrc.ignorePatterns).toEqual(['!**/*', '.compiled']);
    });
  });

  describe('.nxignore', () => {
    it('hides the copied build output from Nx', async () => {
      await generator(tree, { name: 'my-mesh' });

      expect(tree.read('.nxignore', 'utf-8')).toBe('**/.compiled\n');
    });

    it('keeps the existing entries and adds the pattern only once', async () => {
      tree.write('.nxignore', 'tmp');

      await generator(tree, { name: 'mesh-one' });
      await generator(tree, { name: 'mesh-two' });

      expect(tree.read('.nxignore', 'utf-8')).toBe('tmp\n**/.compiled\n');
    });
  });

  describe('package.json', () => {
    it('adds a ts-node-dev script for the serve target, even without a scripts section', async () => {
      tree.write('package.json', JSON.stringify({ name: 'ws' }));

      await generator(tree, { name: 'my-mesh' });

      expect(readJson(tree, 'package.json').scripts['ts-node-dev']).toBe(
        'ts-node-dev'
      );
    });

    it('keeps the existing scripts', async () => {
      tree.write(
        'package.json',
        JSON.stringify({ name: 'ws', scripts: { start: 'nx serve' } })
      );

      await generator(tree, { name: 'my-mesh' });

      expect(readJson(tree, 'package.json').scripts).toEqual({
        start: 'nx serve',
        'ts-node-dev': 'ts-node-dev',
      });
    });

    it('adds the graphql-mesh dependencies, with yamlinc for split files', async () => {
      await generator(tree, { name: 'my-mesh' });

      const [, dependencies, devDependencies] =
        mockedAddDependenciesToPackageJson.mock.calls[0];
      expect(dependencies).toMatchObject({
        '@graphql-mesh/cli': '0.82.24',
        graphql: '16.15.0',
      });
      expect(devDependencies['@graphql-mesh/cross-helpers']).toBe('0.3.3');
      expect(devDependencies['@graphql-mesh/plugin-mock']).toBe('0.1.14');
      expect(Object.keys(devDependencies)).toEqual(
        expect.arrayContaining(['ts-node-dev', 'module-alias', 'yamlinc'])
      );
    });

    it('does not add yamlinc with --singleMeshFile', async () => {
      await generator(tree, { name: 'my-mesh', singleMeshFile: true });

      const [, , devDependencies] =
        mockedAddDependenciesToPackageJson.mock.calls[0];
      expect(devDependencies).not.toHaveProperty('yamlinc');
    });

    it('runs the install task only when the returned callback is called', async () => {
      const callback = await generator(tree, { name: 'my-mesh' });

      expect(installTask).not.toHaveBeenCalled();

      callback();

      expect(installTask).toHaveBeenCalledTimes(1);
    });
  });
});
