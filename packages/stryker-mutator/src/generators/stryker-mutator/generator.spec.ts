import { createTreeWithEmptyV1Workspace } from '@nrwl/devkit/testing';
import {
  addDependenciesToPackageJson,
  logger,
  readProjectConfiguration,
  Tree,
} from '@nrwl/devkit';

import generator from './generator';
import { StrykerMutatorGeneratorSchema } from './schema';

jest.mock('@nrwl/devkit', () => ({
  ...jest.requireActual('@nrwl/devkit'),
  addDependenciesToPackageJson: jest.fn(),
}));

const mockedAddDependenciesToPackageJson = jest.mocked(
  addDependenciesToPackageJson
);

type ProjectEntry = {
  root?: string;
  sourceRoot?: string;
  projectType: 'application' | 'library';
};

/** Adds a project straight to workspace.json, so root can be left out. */
function addProject(tree: Tree, name: string, project: ProjectEntry) {
  const workspace = JSON.parse(tree.read('workspace.json', 'utf-8'));
  workspace.projects[name] = project;
  tree.write('workspace.json', JSON.stringify(workspace));
}

const testApp: ProjectEntry = {
  root: 'apps/test',
  sourceRoot: 'apps/test/src',
  projectType: 'application',
};

describe('stryker-mutator generator', () => {
  let tree: Tree;
  let installTask: jest.Mock;

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.resetAllMocks();

    installTask = jest.fn();
    mockedAddDependenciesToPackageJson.mockReturnValue(installTask);

    tree = createTreeWithEmptyV1Workspace();
  });

  describe.each([
    {
      preset: 'node' as const,
      includes: [],
      excludes: ['environments/**/*', 'polyfills.ts', 'jsdom'],
    },
    {
      preset: 'nestjs' as const,
      includes: ['environments/**/*'],
      excludes: ['polyfills.ts', 'jsdom'],
    },
    {
      preset: 'angular' as const,
      includes: [
        'environments/**/*',
        'polyfills.ts',
        "testEnvironment: 'jsdom'",
      ],
      excludes: [],
    },
  ])('preset: $preset', ({ preset, includes, excludes }) => {
    const options: StrykerMutatorGeneratorSchema = { names: 'test', preset };

    beforeEach(() => {
      addProject(tree, 'test', testApp);
    });

    it('adds a mutate target that points to the stryker config', async () => {
      await generator(tree, options);

      const config = readProjectConfiguration(tree, 'test');
      expect(config.targets?.mutate).toEqual({
        executor: '@diogovcs/stryker-mutator:mutate',
        options: {
          strykerConfig: 'apps/test/stryker.config.js',
        },
      });
    });

    it('writes stryker.config.js from the right template', async () => {
      await generator(tree, options);

      expect(tree.exists('apps/test/stryker.config.js')).toBe(true);
      const content = tree.read('apps/test/stryker.config.js', 'utf-8');

      expect(content).toContain("configFile: './apps/test/jest.config.js'");
      expect(content).toContain("'./apps/test/src/**/*.ts'");
      expect(content).toContain("command: 'nx test test'");
      expect(content).not.toContain('<%');

      includes.forEach((text) => expect(content).toContain(text));
      excludes.forEach((text) => expect(content).not.toContain(text));
    });
  });

  it('targets React components without requiring a build target', async () => {
    addProject(tree, 'test', testApp);
    await generator(tree, { names: 'test', preset: 'react' });

    const config = tree.read('apps/test/stryker.config.js', 'utf-8');
    expect(config).toContain('./apps/test/src/**/*.{js,jsx,ts,tsx}');
    expect(config).toContain('!./apps/test/src/**/*.{spec,test,stories}.');
    expect(config).toContain('./apps/test/jest.config.js');
    expect(config).toContain("testEnvironment: 'jsdom'");
    expect(config).toContain('enableFindRelatedTests: false');
    expect(config).not.toContain('buildCommand');
  });

  it('keeps the targets the project already has', async () => {
    addProject(tree, 'test', testApp);
    const workspace = JSON.parse(tree.read('workspace.json', 'utf-8'));
    workspace.projects.test.targets = {
      test: { executor: '@nrwl/jest:jest' },
    };
    tree.write('workspace.json', JSON.stringify(workspace));

    await generator(tree, { names: 'test', preset: 'node' });

    const config = readProjectConfiguration(tree, 'test');
    expect(config.targets?.test).toEqual({ executor: '@nrwl/jest:jest' });
    expect(config.targets?.mutate).toBeDefined();
  });

  it('uses the folder above sourceRoot when the project has no root', async () => {
    addProject(tree, 'test', {
      sourceRoot: 'apps/test/src',
      projectType: 'application',
    });

    await generator(tree, { names: 'test', preset: 'node' });

    expect(tree.exists('apps/test/stryker.config.js')).toBe(true);
    expect(
      readProjectConfiguration(tree, 'test').targets?.mutate?.options
    ).toEqual({ strykerConfig: 'apps/test/stryker.config.js' });
  });

  it('handles several comma-separated projects', async () => {
    addProject(tree, 'app-one', {
      root: 'apps/app-one',
      sourceRoot: 'apps/app-one/src',
      projectType: 'application',
    });
    addProject(tree, 'app-two', {
      root: 'apps/app-two',
      sourceRoot: 'apps/app-two/src',
      projectType: 'application',
    });

    await generator(tree, { names: 'app-one,app-two', preset: 'node' });

    expect(tree.exists('apps/app-one/stryker.config.js')).toBe(true);
    expect(tree.exists('apps/app-two/stryker.config.js')).toBe(true);
    expect(
      readProjectConfiguration(tree, 'app-one').targets?.mutate
    ).toBeDefined();
    expect(
      readProjectConfiguration(tree, 'app-two').targets?.mutate
    ).toBeDefined();
  });

  describe('when a project has no root and no sourceRoot', () => {
    beforeEach(() => {
      addProject(tree, 'test', { projectType: 'application' });
    });

    it('logs an error', async () => {
      const errorSpy = jest.spyOn(logger, 'error').mockImplementation();

      await generator(tree, { names: 'test', preset: 'node' });

      expect(errorSpy).toHaveBeenCalledWith(
        'Could not generate files for project test'
      );
    });

    it('skips the project instead of writing files to an "undefined" folder', async () => {
      jest.spyOn(logger, 'error').mockImplementation();

      await generator(tree, { names: 'test', preset: 'node' });

      expect(tree.exists('undefined')).toBe(false);
      expect(tree.exists('undefined/stryker.config.js')).toBe(false);
      expect(
        readProjectConfiguration(tree, 'test').targets?.mutate
      ).toBeUndefined();
    });

    it('still sets up the other projects', async () => {
      jest.spyOn(logger, 'error').mockImplementation();
      addProject(tree, 'other', {
        root: 'apps/other',
        sourceRoot: 'apps/other/src',
        projectType: 'application',
      });

      await generator(tree, { names: 'test,other', preset: 'node' });

      expect(tree.exists('apps/other/stryker.config.js')).toBe(true);
    });
  });

  it('skips a project that does not exist in the workspace', async () => {
    const errorSpy = jest.spyOn(logger, 'error').mockImplementation();

    await expect(
      generator(tree, { names: 'missing', preset: 'node' })
    ).resolves.toEqual(expect.any(Function));

    expect(errorSpy).toHaveBeenCalledWith(
      'Could not generate files for project missing'
    );
  });

  describe('dependencies', () => {
    beforeEach(() => {
      addProject(tree, 'test', testApp);
    });

    it('adds the stryker packages as dev dependencies', async () => {
      await generator(tree, { names: 'test', preset: 'node' });

      expect(mockedAddDependenciesToPackageJson).toHaveBeenCalledWith(
        tree,
        {},
        {
          '@stryker-mutator/core': expect.any(String),
          '@stryker-mutator/html-reporter': expect.any(String),
          '@stryker-mutator/jest-runner': expect.any(String),
        }
      );
    });

    it('runs the install task only when the returned callback is called', async () => {
      const callback = await generator(tree, { names: 'test', preset: 'node' });

      expect(installTask).not.toHaveBeenCalled();

      callback();

      expect(installTask).toHaveBeenCalledTimes(1);
    });
  });
});
