const fs = require('node:fs');
const assert = require('node:assert/strict');
module.exports = ({ nx, json, write, read }) => {
  const root = 'packages/math';
  fs.mkdirSync(root + '/src', { recursive: true });
  write(root + '/package.json', {
    name: 'math',
    version: '0.0.0',
    private: true,
    nx: { sourceRoot: root + '/src', projectType: 'library' },
  });
  fs.writeFileSync(
    root + '/jest.config.cjs',
    `module.exports={displayName:'math',testEnvironment:'node',transform:{'^.+[.]ts$':'@swc/jest'}}`
  );
  fs.writeFileSync(
    root + '/src/math.ts',
    `export function double(n:number){ return n*2; }
export function ignored(n:number){ return n+1; }`
  );
  fs.writeFileSync(
    root + '/src/math.spec.ts',
    `import {double,ignored} from './math';
test('doubles',()=>expect(double(3)).toBe(6)); test('weak',()=>expect(ignored(4)).toBeDefined());`
  );
  nx(
    'g',
    '@diogovcs/stryker-mutator:stryker-mutator',
    'math',
    '--preset=node',
    '--interactive=false'
  );
  assert(!fs.existsSync(root + '/project.json'));
  assert.equal(json(root + '/package.json').nx.targets.mutate.cache, false);
  const file = root + '/stryker.config.json';
  const cfg = json(file);
  cfg.incrementalFile = root + '/reports/reuse.json';
  write(file, cfg);
  const run = () =>
    nx('run', 'math:mutate', '--incremental', '--output-style=static');
  run();
  const reportPath = root + '/reports/mutation.json';
  const mutants = () => json(reportPath).files[root + '/src/math.ts'].mutants;
  assert(mutants().some((m) => m.status === 'Killed' && m.killedBy.length));
  assert(mutants().some((m) => m.status === 'Survived'));
  assert(fs.existsSync(cfg.incrementalFile));
  assert.match(
    require('node:util').stripVTControlCharacters(run()),
    /([1-9][0-9]*) of \1 mutant result[(]s[)] are reused/
  );
  cfg.thresholds = { high: 100, low: 100, break: 100 };
  write(file, cfg);
  assert.throws(run, (e) => e.status === 1 && /threshold/i.test(e.stdout));
  console.log('Verified package-only project, survival, reuse and threshold');
};
