const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

test('corrupt archive fails before npm and leaves no consumer', () => {
  const result = spawnSync(
    process.execPath,
    [require.resolve('./run.cjs'), 'gateway16', __filename],
    { encoding: 'utf8', timeout: 10000 }
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unexpected Mesh archive/);
  const dir = result.stdout.match(/^Workspace (.+)$/m)[1];
  assert.match(path.basename(dir), /^Nx Mesh gateway16 /);
  assert(!fs.existsSync(dir));
});
