const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const dest = path.resolve(process.argv[2]);
const dir = fs.mkdtempSync(
  path.join(require('node:os').tmpdir(), 'mesh-pack-')
);
try {
  const src = path.dirname(__dirname);
  for (const f of fs.readdirSync(src)) {
    if (f !== 'templates' && !/\.(cjs|json)$/.test(f)) continue;
    fs.cpSync(path.join(src, f), path.join(dir, f), { recursive: true });
  }
  function normalize(p) {
    if (fs.statSync(p).isDirectory())
      for (const f of fs.readdirSync(p)) normalize(path.join(p, f));
    else fs.chmodSync(p, 0o644);
  }
  normalize(dir);
  const filename = execFileSync(
    process.execPath,
    [
      require.resolve('./tools/node_modules/npm/bin/npm-cli.js'),
      'pack',
      '--silent',
      '--ignore-scripts',
    ],
    { timeout: 60000, cwd: dir, encoding: 'utf8' }
  ).trim();
  require('./verify.cjs')(path.join(dir, filename));
  fs.copyFileSync(path.join(dir, filename), dest, fs.constants.COPYFILE_EXCL);
} finally {
  fs.rmSync(dir, { recursive: true, maxRetries: 3 });
}
