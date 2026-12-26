const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const expected = require('./24/package-lock.json').packages[
  'node_modules/@diogovcs/stryker-mutator'
].integrity;
function verify(file) {
  const digest =
    'sha512-' +
    require('node:crypto')
      .createHash('sha512')
      .update(fs.readFileSync(file))
      .digest('base64');
  assert.equal(digest, expected);
  console.log('Verified archive', digest);
}
function pack(destination) {
  const staging = fs.mkdtempSync(
    path.join(require('node:os').tmpdir(), 'stryker-pack-')
  );
  try {
    const source = path.dirname(__dirname);
    // Reproduce the original Linux archive modes regardless of Git checkout umask.
    for (const name of fs.readdirSync(source)) {
      if (!/\.(cjs|json)$|^README\.md$/.test(name)) continue;
      const file = path.join(staging, name);
      fs.copyFileSync(path.join(source, name), file);
      fs.chmodSync(file, 0o600);
    }
    const name = execFileSync(
      process.execPath,
      [
        path.join(__dirname, 'tools/node_modules/npm/bin/npm-cli.js'),
        'pack',
        '--silent',
        '--ignore-scripts',
      ],
      { cwd: staging, encoding: 'utf8', timeout: 60000 }
    ).trim();
    const packed = path.join(staging, name);
    verify(packed);
    fs.copyFileSync(packed, destination, fs.constants.COPYFILE_EXCL);
  } finally {
    fs.rmSync(staging, { recursive: true, maxRetries: 5 });
  }
}
module.exports = { pack, verify };
if (require.main === module) pack(process.argv[2]);
