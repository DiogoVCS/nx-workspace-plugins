const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const assert = require('node:assert/strict');

module.exports = async function query({ root, env, cli }) {
  const socket = require('node:net').createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  socket.close();
  await once(socket, 'close');
  const windows = process.platform === 'win32';
  const child = spawn(process.execPath, [cli, 'run', 'api:start'], {
    cwd: root,
    env: { ...env, PORT: String(port) },
    detached: !windows,
  });
  let log = '';
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (chunk) => (log += chunk));
  const exited = once(child, 'exit');
  try {
    for (let i = 0; i < 120 && child.exitCode === null; i++) {
      await delay(250);
      const res = await fetch('http://127.0.0.1:' + port + '/graphql', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          query: '{ hello { message } }',
        }),
        signal: AbortSignal.timeout(2000),
      }).catch(() => null);
      if (!res) continue;
      const data = await res.json();
      assert.deepEqual(data, { data: { hello: { message: '/hello' } } });
      return data;
    }
    assert.fail(log);
  } finally {
    if (child.exitCode === null) {
      if (windows)
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
      else process.kill(-child.pid, 'SIGKILL');
      await exited;
    }
  }
};
