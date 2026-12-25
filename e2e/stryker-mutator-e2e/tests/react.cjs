const assert = require('node:assert/strict');
const fs = require('node:fs');
const generateReactLibrary = require('../../react.cjs');

module.exports = function reactMutation(ctx) {
  const { nx, write, json, file } = ctx;
  generateReactLibrary(ctx);
  // This test deliberately has no import of the mutated component. Its
  // presence in the report distinguishes full discovery from related-only.
  write(
    'libs/ui/src/lib/environment.spec.tsx',
    "test('uses jsdom', () => expect(document.body).toBeDefined());"
  );
  nx('test', 'ui', '--runInBand');
  nx(
    'generate',
    '@diogovcs/stryker-mutator:stryker-mutator',
    'ui',
    '--preset=react',
    '--interactive=false'
  );
  const config = 'libs/ui/stryker.config.js';
  const generated = require(file(config));
  // Keep the generated selection, coverage and Jest settings intact.
  write(
    config,
    'module.exports = ' +
      JSON.stringify({
        ...generated,
        concurrency: 1,
        reporters: ['json'],
        jsonReporter: { fileName: 'react-report.json' },
      })
  );
  nx('run', 'ui:mutate');
  const { files, testFiles } = json('react-report.json');
  assert.ok(testFiles['libs/ui/src/lib/environment.spec.tsx']?.tests.length);
  const tests = testFiles['libs/ui/src/lib/ui.spec.tsx']?.tests;
  assert.ok(tests?.length, JSON.stringify(testFiles));
  const component = 'libs/ui/src/lib/ui.tsx';
  assert.ok(
    files[component]?.mutants.some(
      (m) =>
        m.status === 'Killed' &&
        tests.some((test) => m.killedBy?.includes(test.id))
    ),
    JSON.stringify(files)
  );
  assert.ok(!Object.keys(files).some((name) => name.endsWith('.spec.tsx')));
  assert.ok(!fs.existsSync(file('libs/ui/jest.config.js')));
  assert.ok(fs.existsSync(file('libs/ui/jest.config.ts')));
};
