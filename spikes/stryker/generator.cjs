const {
  readProjectConfiguration,
  updateProjectConfiguration,
  joinPathFragments,
  writeJson,
} = require('@nx/devkit');
module.exports = async (tree, { names, preset, testRunner = 'jest' }) => {
  const project = readProjectConfiguration(tree, names);
  const file = (name) => joinPathFragments(project.root, name);
  const config = file('stryker.config.json');
  if (!project.sourceRoot || project.targets?.mutate || tree.exists(config))
    throw Error('Expected a source root and no existing mutation setup');
  const ext = preset === 'react' ? 'tsx' : 'ts';
  const vitest = testRunner === 'vitest';
  if (vitest && preset !== 'node')
    throw Error('Vitest requires the node preset');
  const extensions = ['cts', 'ts', 'cjs', 'js'];
  if (vitest) extensions.push('mts', 'mjs');
  const configs = extensions
    .map((suffix) => file(testRunner + '.config.' + suffix))
    .filter((path) => tree.exists(path));
  if (configs.length !== 1)
    throw Error(
      vitest ? 'Expected one Vitest config' : 'Expected one Jest config'
    );
  const configFile = configs[0];
  const tsconfigFile = file('tsconfig.lib.json');
  if (vitest && !tree.exists(tsconfigFile))
    throw Error('Expected tsconfig.lib.json');
  const runner = vitest
    ? {
        vitest: { configFile, related: false },
        checkers: ['typescript'],
        tsconfigFile,
      }
    : {
        jest: {
          projectType: 'custom',
          configFile,
          enableFindRelatedTests: false,
        },
      };
  writeJson(tree, config, {
    testRunner,
    ...runner,
    coverageAnalysis: 'perTest',
    mutate: [
      project.sourceRoot + '/**/*.' + ext,
      '!' + project.sourceRoot + '/**/*.spec.' + ext,
    ],
    concurrency: 1,
    reporters: ['clear-text', 'json'],
    jsonReporter: { fileName: file('reports/mutation.json') },
    ignorePatterns: ['dist', 'coverage', '.nx', file('reports')],
  });
  project.targets = {
    ...project.targets,
    mutate: {
      executor: '@diogovcs/stryker-mutator:mutate',
      cache: false,
      options: { strykerConfig: config },
    },
  };
  updateProjectConfiguration(tree, names, project);
};
