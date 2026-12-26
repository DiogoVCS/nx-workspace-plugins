const { stripVTControlCharacters } = require('node:util');
// Keep each tarball isolated so one plugin cannot supply the other's peers.
const assert = require('node:assert/strict');
const workspace = require('./workspace.cjs');
const [, , nxVersion = '15.0.4', typescript = '4.8.4'] = process.argv;
for (const version of [nxVersion, typescript])
  assert.match(version, /^\d+\.\d+\.\d+$/);
const cleanToolchain = { nx: nxVersion, typescript };

workspace(
  'graphql-mesh',
  ({ nx }) => {
    const output = stripVTControlCharacters(
      nx(
        'generate',
        '@diogovcs/graphql-mesh:install',
        'gateway',
        '--dry-run',
        '--interactive=false'
      )
    );
    assert.match(
      output.replaceAll('\\', '/'),
      /CREATE apps\/gateway\/config\/\.meshrc\.yml/
    );
  },
  cleanToolchain
);

workspace(
  'stryker-mutator',
  ({ nx, write }) => {
    write('libs/math/project.json', {
      name: 'math',
      root: 'libs/math',
      sourceRoot: 'libs/math/src',
      targets: {},
    });
    const output = stripVTControlCharacters(
      nx(
        'generate',
        '@diogovcs/stryker-mutator:stryker-mutator',
        'math',
        '--preset=node',
        '--dry-run',
        '--interactive=false'
      )
    ).replaceAll('\\', '/');
    assert.match(output, /UPDATE libs\/math\/project\.json/);
    assert.match(output, /CREATE libs\/math\/stryker\.config\.js/);
  },
  cleanToolchain
);
