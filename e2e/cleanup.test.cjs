const assert = require('node:assert/strict');
const test = require('node:test');
const cleanup = require('./cleanup.cjs');

function locked(code) {
  return Object.assign(new Error('rmdir fixture'), { code });
}

test('retries transient removal failures, then stops on success', async () => {
  const waits = [];
  const errors = ['EBUSY', 'EPERM', 'ENOTEMPTY'];
  let calls = 0;
  await cleanup(
    'fixture',
    (root, options) => {
      assert.equal(root, 'fixture');
      assert.deepEqual(options, { recursive: true, force: true });
      const code = errors[calls++];
      if (code) throw locked(code);
    },
    (ms) => waits.push(ms)
  );
  assert.equal(calls, 4);
  assert.deepEqual(waits, [250, 500, 750]);
});

test('reports a persistent lock after a bounded wait', async () => {
  let elapsed = 0;
  let calls = 0;
  const error = locked('EBUSY');
  await assert.rejects(
    cleanup(
      'fixture',
      () => {
        calls++;
        throw error;
      },
      (ms) => {
        elapsed += ms;
      }
    ),
    {
      message: /fixture.*16 attempts.*EBUSY.*rmdir fixture/,
      cause: error,
    }
  );
  assert.equal(calls, 16);
  assert.equal(elapsed, 30000);
});

test('fails immediately on unexpected errors', async () => {
  const error = locked('EIO');
  await assert.rejects(
    cleanup(
      'fixture',
      () => {
        throw error;
      },
      assert.fail
    ),
    error
  );
});
