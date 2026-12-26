const {
  readProjectConfiguration,
  updateProjectConfiguration,
  joinPathFragments,
  writeJson,
} = require('@nx/devkit');
module.exports = async (tree, { names, preset }) => {
  const project = readProjectConfiguration(tree, names);
  const file = (name) => joinPathFragments(project.root, name);
  const config = file('stryker.config.json');
  const configs = ['cts', 'ts', 'cjs', 'js']
    .map((ext) => file('jest.config.' + ext))
    .filter((f) => tree.exists(f));
  const jest = configs[0];
  const ext = preset === 'react' ? 'tsx' : 'ts';
  if (
    !project.sourceRoot ||
    configs.length !== 1 ||
    project.targets?.mutate ||
    tree.exists(config)
  )
    throw Error('Expected fresh project with one Jest config');
  writeJson(tree, config, {
    testRunner: 'jest',
    jest: {
      projectType: 'custom',
      configFile: jest,
      enableFindRelatedTests: false,
    },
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
