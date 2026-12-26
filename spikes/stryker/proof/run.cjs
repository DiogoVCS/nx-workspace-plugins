const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const cwd = fs.mkdtempSync(
  path.join(require('node:os').tmpdir(), 'strict ui ')
);
console.log(cwd);
const npm = (...args) =>
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd,
    stdio: 'inherit',
    timeout: 600000,
  });
const nx = (...args) =>
  execFileSync(
    process.execPath,
    [
      path.join(
        cwd,
        'node_modules/nx',
        require(path.join(cwd, 'node_modules/nx/package.json')).bin.nx
      ),
      ...args,
    ],
    {
      cwd,
      stdio: 'inherit',
      timeout: 180000,
      env: { ...process.env, NX_DAEMON: 'false' },
    }
  );
process.chdir(cwd);
fs.copyFileSync(path.join(__dirname, 'package.json'), 'package.json');
fs.writeFileSync('nx.json', '{}');
fs.writeFileSync(
  'tsconfig.base.json',
  JSON.stringify({
    compilerOptions: {
      jsx: 'react-jsx',
      target: 'es2022',
      module: 'commonjs',
      esModuleInterop: true,
      skipLibCheck: true,
    },
  })
);
npm('pack', path.dirname(__dirname), '--ignore-scripts');
const archive = fs.readdirSync('.').find((f) => f.endsWith('.tgz'));
npm('install', '-DE', '--strict-peer-deps', '--prefer-offline', './' + archive);
nx(
  'g',
  '@nx/react:library',
  'packages/ui',
  '--name=ui',
  '--bundler=none',
  '--unitTestRunner=jest',
  '--linter=none',
  '--interactive=false',
  '--skipFormat',
  '--skipPackageJson',
  '--style=none',
  '--component=true'
);
const spec = 'packages/ui/src/lib/ui.spec.tsx';
const read = (f) => fs.readFileSync(f, 'utf8');
assert.match(read(spec), /expect\(baseElement\).toBeTruthy\(\);/);
fs.appendFileSync(
  spec,
  "\nit('renders the heading',()=>{expect(render(<Ui />).getByRole('heading').textContent).toBe('Welcome to Ui!')});\n"
);
const jest = 'packages/ui/jest.config.cts';
const original = read(jest);
const generate = () =>
  nx(
    'g',
    '@diogovcs/stryker-mutator:stryker-mutator',
    'ui',
    '--preset=react',
    '--interactive=false'
  );
generate();
const config = 'packages/ui/stryker.config.json';
fs.appendFileSync(config, '\n');
const saved = read(config);
assert.throws(generate, (e) => e.status === 1);
assert.equal(read(config), saved);
nx('test', 'ui', '--runInBand', '--output-style=static');
nx('run', 'ui:mutate', '--output-style=static');
const report = JSON.parse(read('packages/ui/reports/mutation.json'));
const tests = report.testFiles[spec].tests;
assert.equal(tests.length, 2);
assert(
  report.files['packages/ui/src/lib/ui.tsx'].mutants.some(
    (m) =>
      m.status === 'Killed' &&
      m.killedBy.includes(
        tests.find((t) => t.name.includes('renders the heading')).id
      )
  )
);
assert.equal(read(jest), original);
assert.equal(read(config), saved);
console.log('Verified discovery, TSX kill and preservation');
