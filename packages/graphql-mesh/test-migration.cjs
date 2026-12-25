// Run with npx nx run graphql-mesh:test-migration.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

test('the installed Mesh package migrates a customized Nx workspace exactly once', (t) => {
  const root = fs.mkdtempSync(
    path.join(require('node:os').tmpdir(), 'mesh migration ')
  );
  t.after(() =>
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 })
  );
  const file = (name) => path.join(root, name);
  const write = (name, data) => {
    fs.mkdirSync(path.dirname(file(name)), { recursive: true });
    fs.writeFileSync(
      file(name),
      typeof data === 'string' ? data : JSON.stringify(data)
    );
  };
  const read = (name) => fs.readFileSync(file(name), 'utf8');
  const json = (name) => JSON.parse(read(name));
  const env = {
    ...process.env,
    NX_DAEMON: 'false',
    NX_MIGRATE_USE_LOCAL: 'true',
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_legacy_peer_deps: 'true',
  };
  const npm = process.env.npm_execpath.replace(/npx-cli\.js$/, 'npm-cli.js');
  const run = (...args) => {
    const installing = args[0] === npm && args[1] === 'install';
    const timeout = (installing ? 15 : 4) * 60_000;
    const started = Date.now();
    const command = [process.execPath, ...args]
      .map((arg) => JSON.stringify(arg))
      .join(' ');
    try {
      return execFileSync(process.execPath, args, {
        cwd: root,
        env,
        encoding: 'utf8',
        timeout,
        stdio: 'pipe',
      });
    } catch (error) {
      throw new Error(
        [
          command +
            ' failed after ' +
            (Date.now() - started) +
            'ms (limit ' +
            timeout +
            'ms)',
          error.message,
          error.stdout,
          error.stderr,
        ].join('\n'),
        { cause: error }
      );
    } finally {
      if (installing)
        t.diagnostic(command + ' took ' + (Date.now() - started) + 'ms');
    }
  };
  const dist = path.resolve(__dirname, '../../dist/packages/graphql-mesh');
  const filename = require('../../tools/release/archive.cjs').installArchive(
    'graphql-mesh',
    root,
    () => JSON.parse(run(npm, 'pack', dist, '--silent', '--json'))[0].filename
  );
  const plugin = '@diogovcs/graphql-mesh';
  write('package.json', {
    name: 'sample',
    private: true,
    dependencies: {
      nx: '15.0.4',
      '@nrwl/devkit': '15.0.4',
      '@nrwl/workspace': '15.0.4',
      typescript: '4.8.4',
      dotenv: '10.0.0',
      [plugin]: 'file:' + filename,
    },
    devDependencies: { '@babel/preset-env': '7.20.2' },
  });
  run(npm, 'install', '--prefer-offline', '--ignore-scripts');
  const installed = file('node_modules/' + plugin);
  const pkg = require(path.join(installed, 'package.json'));
  const manifest = require(path.resolve(
    installed,
    pkg['nx-migrations'].migrations
  ));
  assert.equal(manifest.packageJsonUpdates, undefined);
  const name = 'update-1.0.0';
  const migration = manifest.schematics[name];
  assert.equal(migration.cli, 'nx');
  assert.equal(
    typeof require(path.resolve(installed, migration.factory)).default,
    'function'
  );
  write('nx.json', { npmScope: 'sample' });
  write('migrations.json', {
    migrations: [{ ...migration, name, package: plugin }],
  });
  const dir = 'apps/team/api/';
  const project = dir + 'project.json';
  write(project, {
    name: 'api',
    projectType: 'application',
    sourceRoot: dir + 'src',
    targets: {
      build: { executor: plugin + ':build' },
      serve: { executor: plugin + ':serve' },
      test: {
        executor: '@nrwl/jest:jest',
        options: { jestConfig: dir + 'jest.config.js' },
      },
    },
  });
  const originals = {
    'src/main.ts': 'export const custom = true;',
    'jest.config.js': 'module.exports = {verbose:true};',
    'tsconfig.lib.json': '{"compilerOptions":{"strict":true}}',
    'babel-jest.config.json': '{"comments":false}',
  };
  for (const [name, content] of Object.entries(originals))
    write(dir + name, content);
  const migrate = () =>
    run(
      file('node_modules/nx/bin/nx.js'),
      'migrate',
      '--run-migrations=migrations.json'
    );
  migrate();
  assert.equal(json(project).targets.start.executor, plugin + ':start');
  assert.equal(
    json(project).targets.test.options.jestConfig,
    dir + 'jest.config.js'
  );
  assert.equal(
    json('package.json').devDependencies['@babel/preset-env'],
    '7.20.2'
  );
  assert.deepEqual(json(dir + 'tsconfig.json').references, [
    { path: './tsconfig.lib.json' },
  ]);
  const snapshot = [read(project), read('package.json')];
  assert.match(migrate(), /No changes were made/);
  assert.deepEqual([read(project), read('package.json')], snapshot);
  for (const [name, content] of Object.entries(originals))
    assert.equal(read(dir + name), content);
});
