const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const [major = '24', manager = 'npm', archive] = process.argv.slice(2);
assert(['22', '23', '24'].includes(major));
assert(
  manager === 'npm' || (major === '24' && ['pnpm', 'yarn'].includes(manager))
);
const input = archive && path.resolve(archive);
const fixture = path.join(__dirname, manager === 'npm' ? major : 'alternate');
const cwd = fs.realpathSync.native(
  fs.mkdtempSync(
    path.join(require('node:os').tmpdir(), 'Nx ' + major + ' ' + manager + ' ')
  )
);
console.log(cwd);
const command = require.resolve('./command.cjs');
const tools = path.join(__dirname, 'tools/node_modules');
const npmCli = path.join(tools, 'npm/bin/npm-cli.js');
process.env.npm_execpath = npmCli;
const managerCli = path.join(
  tools,
  manager === 'pnpm' ? 'pnpm/bin/pnpm.cjs' : '@yarnpkg/cli-dist/bin/yarn.js'
);
process.env.PATH = path.join(tools, '.bin') + path.delimiter + process.env.PATH;
try {
  const run = (args) =>
    execFileSync(process.execPath, [command, '900000', ...args], {
      cwd,
      stdio: 'inherit',
      timeout: 930000,
    });
  const npm = (...args) => run([process.env.npm_execpath, ...args]);
  const read = (f) => fs.readFileSync(f, 'utf8');
  const write = (f, data) => fs.writeFileSync(f, JSON.stringify(data, null, 2));
  const json = (f) => JSON.parse(read(f));
  const invoke = (...args) =>
    execFileSync(
      process.execPath,
      [
        command,
        '300000',
        path.join(
          cwd,
          'node_modules/nx',
          require(path.join(cwd, 'node_modules/nx/package.json')).bin.nx
        ),
        ...args,
      ],
      {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', args[0] === 'g' ? 'pipe' : 'inherit'],
        timeout: 330000,
        env: { ...process.env, NX_DAEMON: 'false' },
      }
    );
  const nx = (...args) => {
    try {
      const out = invoke(...args);
      console.log(out);
      return out;
    } catch (e) {
      console.error(e.stdout, e.stderr ?? '');
      throw e;
    }
  };
  process.chdir(cwd);
  fs.writeFileSync('.nxignore', '.stryker-tmp/\n');
  fs.copyFileSync(path.join(fixture, 'package.json'), 'package.json');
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
  const { pack, verify } = require('./archive.cjs');
  if (input) fs.copyFileSync(input, 'plugin.tgz');
  else pack('plugin.tgz');
  verify('plugin.tgz');
  const lock = {
    npm: 'package-lock.json',
    pnpm: 'pnpm-lock.yaml',
    yarn: 'yarn.lock',
  }[manager];
  fs.copyFileSync(path.join(fixture, lock), lock);
  if (manager === 'npm') npm('ci', '--strict-peer-deps', '--prefer-offline');
  else {
    fs.copyFileSync(
      path.join(
        fixture,
        manager === 'pnpm' ? 'pnpm-workspace.yaml' : '.yarnrc.yml'
      ),
      manager === 'pnpm' ? 'pnpm-workspace.yaml' : '.yarnrc.yml'
    );
    assert.equal(
      execFileSync(process.execPath, [managerCli, '--version'], {
        encoding: 'utf8',
      }).trim(),
      manager === 'pnpm' ? '10.28.0' : '4.19.0'
    );
    run([
      managerCli,
      'install',
      manager === 'pnpm' ? '--frozen-lockfile' : '--immutable',
    ]);
  }
  assert.equal(
    json('node_modules/nx/package.json').version,
    json('package.json').devDependencies.nx
  );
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

  assert.match(read(spec), /expect\(baseElement\).toBeTruthy\(\);/);
  fs.appendFileSync(
    spec,
    "\nit('renders the heading',()=>{expect(render(<Ui />).getByRole('heading').textContent).toBe('Welcome to Ui!')});\n"
  );
  const jest =
    'packages/ui/' +
    fs.readdirSync('packages/ui').find((f) => /^jest.config\.c?[jt]s$/.test(f));
  assert(fs.existsSync(jest));
  fs.appendFileSync(jest, "\nmodule.exports.globals={marker:'custom'};\n");
  fs.appendFileSync(
    spec,
    "\nit('uses project config',()=>expect(globalThis.marker).toBe('custom'));\n"
  );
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
  assert.equal(tests.length, 3);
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
  require('./package-test.cjs')({ nx, json, write, read });
  if (major === '24' && manager === 'npm')
    require('./vitest.cjs')({ nx, json, read });
} finally {
  process.chdir(__dirname);
  fs.rmSync(cwd, { recursive: true, maxRetries: 10, retryDelay: 250 });
}
