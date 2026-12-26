const {
  readProjectConfiguration,
  updateProjectConfiguration,
  joinPathFragments,
  writeJson,
} = require('@nx/devkit');
module.exports = async (tree, { names }) => {
  const project = readProjectConfiguration(tree, names);
  const file = (name) => joinPathFragments(project.root, name);
  const config = file('stryker.config.json');
  const jest = file('jest.config.cts');
  if (
    !project.sourceRoot ||
    !tree.exists(jest) ||
    project.targets?.mutate ||
    tree.exists(config)
  )
    throw Error('Expected fresh Nx React library with jest.config.cts');
  writeJson(tree, config, {
    testRunner: 'jest',
    jest: {
      projectType: 'custom',
      configFile: jest,
      enableFindRelatedTests: false,
    },
    coverageAnalysis: 'perTest',
    mutate: [
      project.sourceRoot + '/**/*.tsx',
      '!' + project.sourceRoot + '/**/*.spec.tsx',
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
