// Run only inside an empty, disposable, installed consumer.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { spawn, execFileSync } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const local = require('node:module').createRequire(
  path.resolve('package.json')
);
const { graphql, buildSchema, parse } = local('graphql');
const composeOnly = process.argv[2] === 'compose-only';
const packageLayout = process.argv[2] === 'package';
const windows = process.platform === 'win32';
const useStopFile = windows || packageLayout;
const nx = composeOnly
  ? null
  : path.resolve('node_modules/nx', local('nx/package.json').bin.nx);
const read = (f) => fs.readFileSync(f, 'utf8');
const write = (f, data) => fs.writeFileSync(f, data, { flag: 'wx' });
const host = '127.0.0.1';
const listen = async (server, port = 0) => {
  server.listen(port, host);
  await once(server, 'listening');
  return 'http://' + host + ':' + server.address().port;
};
const close = async (server) => {
  if (!server.listening) return;
  const closed = once(server, 'close');
  server.close();
  server.closeAllConnections();
  await closed;
};
const schema = buildSchema(
  'type Query { author(id: ID!): Author } type Author { id: ID!, name: String! }'
);
const ids = [];
const body = async (request) => {
  let s = '';
  for await (const chunk of request) s += chunk;
  return JSON.parse(s);
};
const authors = http.createServer(async (req, res) => {
  try {
    const { query, variables, operationName } = await body(req);
    const response = await graphql({
      schema,
      source: query,
      variableValues: variables,
      operationName,
      rootValue: {
        author: ({ id }) => {
          ids.push(id);
          return { id, name: id === '42' ? 'Ada' : 'Unknown' };
        },
      },
    });
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(response));
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
  }
});
let hits = 0;
const books = http.createServer((req, res) => {
  if (req.url !== '/book') {
    res.writeHead(404);
    return res.end();
  }
  hits++;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ title: 'Engines', authorId: '42' }));
});
const env = {
  ...process.env,
  NX_DAEMON: 'false',
  NX_NO_CLOUD: 'true',
  NO_COLOR: '1',
};
function start(args) {
  console.log(composeOnly ? 'compose' : 'nx', ...args);
  const child = spawn(
    process.execPath,
    composeOnly
      ? args
      : [
          nx,
          ...args,
          args.includes('catalog:serve')
            ? '--output-style=stream'
            : '--output-style=static',
        ],
    { env, detached: !windows, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  let log = '';
  for (const s of [child.stdout, child.stderr])
    s.on('data', (b) => {
      log += b;
      process.stdout.write(b);
    });
  const stop = () => {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null)
      return;
    if (windows)
      execFileSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
        timeout: 15000,
      });
    else process.kill(-child.pid, 'SIGKILL');
  };
  const timer = setTimeout(stop, 90000);
  const done = once(child, 'close')
    .then(([code, signal]) => ({ code, signal, log }))
    .finally(() => clearTimeout(timer));
  return { done, stop, log: () => log, child };
}
async function run(args, error) {
  const result = await start(args).done;
  assert.equal(result.code, error ? 1 : 0);
  if (error) assert.match(result.log, error);
}
const root = 'apps/catalog/';
const sdl = root + 'generated/books.graphql';
const graph = root + 'generated/supergraph.graphql';
const config = root + 'mesh.config.ts';
const ext = root + 'extensions.graphql';
async function query(field = 'book') {
  const portProbe = http.createServer();
  const url = await listen(portProbe);
  env.GATEWAY_PORT = String(portProbe.address().port);
  await close(portProbe);
  if (useStopFile) {
    env.MESH_PROOF_BIN = path.resolve(
      'node_modules/@graphql-hive/gateway',
      local('@graphql-hive/gateway/package.json').bin['hive-gateway']
    );
    env.MESH_PROOF_STOP = path.resolve('stop-' + hits);
    env.NODE_OPTIONS =
      '--require "' + require.resolve('./stop.cjs').replaceAll('\\', '/') + '"';
  }
  const proc = start(['run', 'catalog:serve']);
  delete env.NODE_OPTIONS;
  try {
    const deadline = Date.now() + 45000;
    while (!proc.log().includes('Listening on')) {
      assert(
        proc.child.exitCode === null &&
          proc.child.signalCode === null &&
          Date.now() < deadline,
        'Gateway startup failed'
      );
      await sleep(100);
    }
    const before = hits;
    const authorCalls = ids.length;
    const response = await fetch(url + '/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: '{ book: ' + field + ' { title author { id name } } }',
      }),
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json();
    console.log('Query', JSON.stringify(data));
    assert.equal(response.status, 200);
    assert.deepEqual(data, {
      data: { book: { title: 'Engines', author: { id: '42', name: 'Ada' } } },
    });
    assert.equal(hits, before + 1);
    assert.equal(ids.length, authorCalls + 1);
    assert.equal(ids.at(-1), '42');
    const pid = Number(
      require('node:util')
        .stripVTControlCharacters(proc.log())
        .match(/Gateway pid (\d+)/)[1]
    );
    if (useStopFile) write(env.MESH_PROOF_STOP, 'stop');
    else process.kill(pid, 'SIGTERM');
    const result = await proc.done;
    assert.match(result.log, /Stopped the server successfully/);
    assert.equal(result.code, 0);
    await listen(portProbe, Number(env.GATEWAY_PORT));
    await close(portProbe);
    console.log('Clean exit and port reuse');
  } finally {
    proc.stop();
    await proc.done;
    await close(portProbe);
  }
}
async function main() {
  assert(!fs.existsSync('apps'));
  write('nx.json', '{}');
  env.BOOKS_URL = await listen(books);
  env.AUTHORS_URL = await listen(authors);
  const malformed = await fetch(env.AUTHORS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: 'fixture-marker',
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(malformed.status, 400);
  assert.equal(await malformed.text(), 'Bad Request');
  if (composeOnly) {
    assert.equal(local('graphql').version, '17.1.0');
    for (const f of ['books.json', 'extensions.graphql', 'mesh.config.ts'])
      fs.copyFileSync(
        path.join(__dirname, '../templates', f),
        f,
        fs.constants.COPYFILE_EXCL
      );
    const cli = path.resolve(
      'node_modules/@graphql-mesh/compose-cli',
      local('@graphql-mesh/compose-cli/package.json').bin['mesh-compose']
    );
    await run([cli, '--subgraph', 'Books', '-o', 'book.graphql']);
    await run([cli, '-o', 'supergraph.graphql']);
    parse(read('book.graphql'));
    parse(read('supergraph.graphql'));
    assert.match(read('supergraph.graphql'), /authorId/);
    console.log('Pass compose-only', local('graphql').version);
    return;
  }
  fs.mkdirSync('apps/custom', { recursive: true });
  write('apps/custom/main.ts', '// hand-owned');
  await run(
    ['g', '@lab/mesh-v2:gateway', 'custom', '--interactive=false'],
    /Choose a new project/
  );
  assert.equal(read('apps/custom/main.ts'), '// hand-owned');
  assert(!fs.existsSync('apps/custom/project.json'));
  const generate = [
    'g',
    '@lab/mesh-v2:gateway',
    'catalog',
    '--interactive=false',
  ];
  await run(generate);
  const original = read(config);
  const project = JSON.parse(read(root + 'project.json'));
  for (const target of Object.values(project.targets))
    assert.equal(target.cache, false);
  assert(!project.targets.serve.outputs);
  await run(generate, /Choose a new project/);
  assert.equal(read(config), original);
  for (const [action, file] of [
    ['emit', 'books.graphql'],
    ['compose', 'supergraph.graphql'],
  ])
    assert.deepEqual(project.targets[action].outputs, [
      '{projectRoot}/generated/' + file,
    ]);
  if (packageLayout) {
    // Test execution from npm workspace metadata after generation.
    const manifest = JSON.parse(read('package.json'));
    manifest.workspaces = ['apps/*'];
    fs.writeFileSync('package.json', JSON.stringify(manifest));
    write(
      root + 'package.json',
      JSON.stringify({
        name: 'catalog',
        private: true,
        version: '0.0.0',
        nx: { targets: project.targets },
      })
    );
    fs.unlinkSync(root + 'project.json');
  }
  const compose = ['run', 'catalog:compose'];
  fs.renameSync(config, config + '.hold');
  try {
    await run(compose, /Missing mesh.config.ts/);
  } finally {
    fs.renameSync(config + '.hold', config);
  }
  assert(!fs.existsSync(graph));
  await run(['run', 'catalog:serve'], /ENOENT.*supergraph.graphql/);
  await run(['run', 'catalog:emit']);
  parse(read(sdl));
  assert.match(read(sdl), /type Book\b/);
  await run(compose);
  parse(read(graph));
  await query();
  const owned = root + 'owned.graphql';
  write(
    owned,
    '# Maintained manually\n' + read(sdl).split('\n').slice(1).join('\n')
  );
  const snapshot = read(owned);
  env.BOOKS_MODE = 'authored';
  const edits = read(ext) + '\n# maintained by user\n';
  fs.writeFileSync(ext, edits);
  await run(compose);
  await query();
  assert.equal(read(owned), snapshot);
  assert.equal(read(config), original);
  assert.equal(read(ext), edits);
  // Independent hand-written Connect contract, with a different public query.
  fs.renameSync(owned, owned + '.edited');
  const hand = read(path.join(__dirname, 'hand.graphql')).replace(
    'http://books.invalid',
    env.BOOKS_URL
  );
  write(owned, hand);
  await run(compose);
  assert.match(read(graph), /featured: Book/);
  await query('featured');
  assert.equal(read(owned), hand);
  assert.equal(read(ext), edits);
  assert.equal(read(owned + '.edited'), snapshot);
  const valid = read(graph);
  fs.renameSync(owned, owned + '.saved');
  write(owned, 'type Bad {');
  await run(compose, /Syntax Error|Unexpected|Expected/);
  assert.equal(read(graph), valid);
  fs.renameSync(owned, owned + '.bad');
  fs.renameSync(owned + '.saved', owned);
  fs.appendFileSync(graph, '# local edit\n');
  await run(compose, /Refusing unowned or modified output/);
  assert.equal(read(graph), valid + '# local edit\n');
  assert(
    !fs.readdirSync(root + 'generated').some((f) => f.startsWith('stage-'))
  );
  if (packageLayout) assert(!fs.existsSync(root + 'project.json'));
  console.log('Pass', local('graphql').version);
}
main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => Promise.all([close(books), close(authors)]));
