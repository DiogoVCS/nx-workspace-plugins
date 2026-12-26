const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

test('unexpected bytes fail before install and leave no consumer', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bad candidate '));
  try {
    const archive = path.join(root, 'wrong.tgz');
    fs.writeFileSync(archive, 'wrong');
    const result = spawnSync(
      process.execPath,
      [require.resolve('./run.cjs'), '24', 'npm', archive],
      { encoding: 'utf8', timeout: 15000 }
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /sha512-/);
    assert(!fs.existsSync(result.stdout.trim()));
  } finally {
    fs.rmSync(root, { recursive: true });
  }
});
test('supervisor preserves exit status and bounds stalled commands', () => {
  const run = (limit, code) =>
    spawnSync(
      process.execPath,
      [require.resolve('./command.cjs'), String(limit), '-e', code],
      { timeout: 20000, encoding: 'utf8' }
    );
  assert.equal(run(5000, 'process.exit(7)').status, 7);
  const stalled = run(500, 'setInterval(()=>{},1000)');
  assert.equal(stalled.status, 124, stalled.stderr);
});
