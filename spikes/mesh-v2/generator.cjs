const { addProjectConfiguration, getProjects } = require('@nx/devkit');
const fs = require('node:fs');
const path = require('node:path');
module.exports = async (tree, { name }) => {
  const root = 'apps/' + name;
  if (
    !/^[a-z][a-z0-9-]*$/.test(name) ||
    getProjects(tree).has(name) ||
    tree.exists(root) ||
    tree.children(root).length
  )
    throw Error('Choose a new project and empty directory');
  const target = (action, file) => ({
    executor: '@lab/mesh-v2:mesh',
    cache: false,
    options: { action },
    ...(file ? { outputs: ['{projectRoot}/generated/' + file] } : {}),
  });
  addProjectConfiguration(tree, name, {
    root,
    projectType: 'application',
    targets: {
      emit: target('emit', 'books.graphql'),
      compose: target('compose', 'supergraph.graphql'),
      serve: target('serve'),
    },
  });
  const dir = path.join(__dirname, 'templates');
  for (const f of fs.readdirSync(dir))
    tree.write(root + '/' + f, fs.readFileSync(path.join(dir, f)));
};
