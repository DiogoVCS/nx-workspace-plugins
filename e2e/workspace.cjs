const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');
const test = require('node:test');
const cleanup = require('./cleanup.cjs');

module.exports = (plugin, check) =>
  test(plugin + ' installed tarball', async (t) => {
    const root = fs.mkdtempSync(
      path.join(require('node:os').tmpdir(), 'nx consumer ')
    );
    const file = (name) => path.join(root, name);
    t.after(() => cleanup(root));
    const write = (name, value) => {
      fs.mkdirSync(path.dirname(file(name)), { recursive: true });
      fs.writeFileSync(
        file(name),
        typeof value === 'string' ? value : JSON.stringify(value)
      );
    };
    const read = (name) => fs.readFileSync(file(name), 'utf8');
    const json = (name) => JSON.parse(read(name));
    const env = {
      ...process.env,
      NX_DAEMON: 'false',
      NX_SKIP_NX_CACHE: 'true',
      npm_config_legacy_peer_deps: 'true',
      npm_config_audit: 'false',
      npm_config_fund: 'false',
      PATH:
        path.join(root, 'node_modules', '.bin') +
        path.delimiter +
        process.env.PATH,
    };
    const cli = file('node_modules/nx/bin/nx.js');
    const npm = process.env.npm_execpath?.replace(/npx-cli\.js$/, 'npm-cli.js');
    assert.ok(npm, 'Run with npx nx e2e');
    function run(args, expectedError) {
      const installing = args[0] === npm && ['ci', 'install'].includes(args[1]);
      const timeout = (installing ? 15 : 4) * 60_000;
      const started = Date.now();
      const result = spawnSync(process.execPath, args, {
        cwd: root,
        env,
        encoding: 'utf8',
        timeout,
      });
      const elapsed = Date.now() - started;
      const command = [process.execPath, ...args]
        .map((arg) => JSON.stringify(arg))
        .join(' ');
      const summary = `${command} took ${elapsed}ms (limit ${timeout}ms)`;
      if (installing) t.diagnostic(summary);
      const output = [result.stdout, result.stderr].join('\n');
      const details = [
        summary,
        result.error?.message ?? 'exit ' + result.status,
        output,
      ].join('\n');
      if (result.error) throw new Error(details, { cause: result.error });
      if (expectedError) {
        assert.ok(result.status > 0, details);
        assert.match(output, expectedError, details);
      } else assert.equal(result.status, 0, details);
      return result.stdout;
    }
    for (const name of ['package.json', 'package-lock.json'])
      fs.copyFileSync(path.join(__dirname, 'consumer', name), file(name));
    run([npm, 'ci', '--prefer-offline', '--ignore-scripts']);
    const archive = require('../tools/release/archive.cjs').installArchive(
      plugin,
      root,
      () =>
        JSON.parse(
          run([
            npm,
            'pack',
            path.resolve(__dirname, '../dist/packages', plugin),
            '--json',
            '--silent',
          ])
        )[0].filename
    );
    run([npm, 'install', './' + archive, '--offline']);
    fs.unlinkSync(file(archive));
    env.npm_config_offline = 'true';
    write('nx.json', {
      npmScope: 'demo',
      workspaceLayout: { appsDir: 'apps', libsDir: 'libs' },
      tasksRunnerOptions: {
        default: { runner: 'nx/tasks-runners/default', options: {} },
      },
    });
    write('tsconfig.base.json', { compilerOptions: { skipLibCheck: true } });
    const nx = (...args) => run([cli, ...args]);
    await check({
      t,
      root,
      file,
      write,
      read,
      json,
      nx,
      env,
      cli,
      fail: (error, ...args) => run([cli, ...args], error),
    });
  });
