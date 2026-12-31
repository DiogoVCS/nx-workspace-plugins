const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const [name, archive, layout = 'project'] = process.argv.slice(2);
if (
  !['gateway16', 'compose17'].includes(name) ||
  !['project', 'package'].includes(layout)
)
  throw Error('Select gateway16 or compose17 and a valid layout');
const cwd = fs.realpathSync.native(
  fs.mkdtempSync(
    path.join(require('node:os').tmpdir(), 'Nx Mesh ' + name + ' ')
  )
);
console.log('Workspace', cwd);
try {
  if (name === 'gateway16') {
    const file = path.join(cwd, 'plugin.tgz');
    fs.copyFileSync(archive, file);
    require('./verify.cjs')(file);
  }
  for (const file of ['package.json', 'package-lock.json'])
    fs.copyFileSync(path.join(__dirname, name, file), path.join(cwd, file));
  const npm = require.resolve('./tools/node_modules/npm/bin/npm-cli.js');
  const run = (args, stdio = 'inherit') =>
    execFileSync(process.execPath, args, { cwd, stdio, timeout: 900000 });
  run([
    npm,
    'ci',
    '--strict-peer-deps',
    '--engine-strict',
    '--prefer-offline',
    '--no-audit',
    '--no-fund',
  ]);
  run([npm, 'ls', '--all'], 'ignore');
  run([
    require.resolve('./test.cjs'),
    name === 'compose17' ? 'compose-only' : layout,
  ]);
} finally {
  fs.rmSync(cwd, { recursive: true, maxRetries: 10, retryDelay: 250 });
}
