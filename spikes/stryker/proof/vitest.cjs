const fs = require('node:fs');
const assert = require('node:assert/strict');
module.exports = ({ nx, json, read }) => {
  nx(
    'g',
    '@nx/js:library',
    'packages/calc',
    '--name=calc',
    '--bundler=none',
    '--unitTestRunner=vitest',
    '--linter=none',
    '--interactive=false',
    '--skipFormat',
    '--skipPackageJson'
  );
  const root = 'packages/calc';
  const file = root + '/src/lib/calc.ts';
  fs.writeFileSync(
    file,
    `export function calc(n:number): number { return n * 2; }
export function label(): 'ok' { return 'ok'; }`
  );
  fs.writeFileSync(
    root + '/src/lib/calc.spec.ts',
    `import {calc,label} from './calc';
it('works',()=>{expect(calc(3)).toBe(6);expect(label()).toBe('ok')});`
  );
  const project = root + '/project.json';
  const config = root + '/stryker.config.json';
  const vitest = root + '/vitest.config.mts';
  const tsconfig = root + '/tsconfig.lib.json';
  const originals = [project, vitest, tsconfig].map(read);
  const generate = (...args) =>
    nx(
      'g',
      '@diogovcs/stryker-mutator:stryker-mutator',
      'calc',
      '--preset=node',
      '--testRunner=vitest',
      '--interactive=false',
      ...args
    );
  const rejected = (reason) => {
    assert.throws(
      generate,
      (e) => e.status === 1 && (e.stdout + e.stderr).includes(reason)
    );
    assert.equal(read(project), originals[0]);
    assert(!fs.existsSync(config));
  };
  const extra = root + '/vitest.config.ts';
  fs.copyFileSync(vitest, extra, fs.constants.COPYFILE_EXCL);
  rejected('Expected one Vitest config');
  fs.unlinkSync(extra);
  fs.renameSync(tsconfig, tsconfig + '.bak');
  rejected('Expected tsconfig.lib.json');
  fs.renameSync(tsconfig + '.bak', tsconfig);
  generate('--dry-run');
  assert(!fs.existsSync(config));
  assert.equal(read(project), originals[0]);
  generate();
  assert.equal(json(project).targets.mutate.cache, false);
  const cfg = json(config);
  assert.equal(cfg.coverageAnalysis, 'perTest');
  assert.deepEqual(cfg.vitest, { configFile: vitest, related: false });
  assert(!cfg.jest);
  assert.deepEqual(cfg.checkers, ['typescript']);
  assert.equal(cfg.tsconfigFile, tsconfig);
  assert.equal(cfg.jsonReporter.fileName, root + '/reports/mutation.json');
  nx('test', 'calc', '--output-style=static');
  nx('run', 'calc:mutate', '--output-style=static');
  const report = json(cfg.jsonReporter.fileName);
  const mutants = report.files[file].mutants;
  assert(mutants.some((m) => m.status === 'Killed' && m.killedBy.length));
  assert(
    mutants.some(
      (m) => m.status === 'CompileError' && m.mutatorName === 'StringLiteral'
    )
  );
  assert.deepEqual([vitest, tsconfig].map(read), originals.slice(1));
  console.log('Verified Vitest and type-invalid mutant');
};
