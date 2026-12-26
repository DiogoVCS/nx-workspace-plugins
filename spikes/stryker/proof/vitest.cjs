const fs = require('node:fs');
const assert = require('node:assert/strict');
module.exports = ({ nx, json, write, read }) => {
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
  const project = json(root + '/project.json');
  const config = root + '/stryker.config.json';
  project.targets = {
    ...project.targets,
    mutate: {
      executor: '@diogovcs/stryker-mutator:mutate',
      cache: false,
      options: { strykerConfig: config },
    },
  };
  write(root + '/project.json', project);
  const cfg = {
    ...json('packages/math/stryker.config.json'),
    testRunner: 'vitest',
    vitest: { configFile: root + '/vitest.config.mts', related: false },
    mutate: [file],
    checkers: ['typescript'],
    tsconfigFile: root + '/tsconfig.lib.json',
    jsonReporter: { fileName: root + '/reports/mutation.json' },
  };
  for (const key of ['jest', 'incrementalFile', 'thresholds']) delete cfg[key];
  write(config, cfg);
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
  console.log('Verified Vitest and type-invalid mutant');
};
