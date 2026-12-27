const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const plan = require('./plan.cjs');
const {
  green,
  registryState,
  state,
  processPackages,
} = require('./publish.cjs');
const { integrity, installArchive } = require('./archive.cjs');
function fixture(t) {
  const cwd = fs.mkdtempSync(
    path.join(require('node:os').tmpdir(), 'release test ')
  );
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('config', 'user.name', 'Release test');
  git('config', 'user.email', 'test@example.invalid');
  function commit(subject, ...files) {
    for (const file of files) {
      const target = path.join(cwd, 'packages', file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.appendFileSync(target, subject + '\n');
    }
    git('add', '.');
    git('commit', '-qm', subject);
  }
  commit('init', 'graphql-mesh/src/a.ts', 'stryker-mutator/src/b.ts');
  git('tag', 'graphql-mesh-1.1.0');
  git('tag', 'stryker-mutator-0.2.7');
  return { cwd, git, commit };
}
test('independent history, path routing, no-op and release boundaries', (t) => {
  const { cwd, commit, git } = fixture(t);
  const versions = () => plan(cwd).packages.map((p) => p.version);
  commit('docs: update', 'graphql-mesh/README.md');
  commit('test: new tests', 'graphql-mesh/src/x.ts');
  commit('feat: test only', 'stryker-mutator/src/b.spec.ts');
  assert.deepEqual(
    plan(cwd).packages.map((p) => p.bump),
    [null, null]
  );
  commit('fix: both', 'graphql-mesh/src/a.ts', 'stryker-mutator/src/b.ts');
  assert.deepEqual(versions(), ['1.1.1', '0.2.8']);
  commit('feat: UI', 'stryker-mutator/src/b.ts');
  commit('perf: faster', 'stryker-mutator/src/b.ts');
  assert.deepEqual(versions(), ['1.1.1', '0.3.0']);
  assert.doesNotMatch(plan(cwd).packages[0].notes, /UI/);
  git('tag', 'graphql-mesh-1.1.1');
  assert.equal(plan(cwd).packages[0].bump, null);
  assert.equal(git('status', '--porcelain'), '');
  assert.equal(git('remote'), '');
});
for (const subject of [
  'feat!: incompatible',
  'fix(ui): change\n\nBREAKING CHANGE: review',
]) {
  test('holds ' + subject.split('\n')[0], (t) => {
    const { cwd, commit } = fixture(t);
    commit(subject, 'stryker-mutator/src/b.ts');
    assert.throws(() => plan(cwd), /Breaking/);
  });
}
test('Stryker stability promotion requires the original tag', (t) => {
  const { cwd, git } = fixture(t);
  git('tag', 'stryker-mutator-0.3.0');
  assert.throws(() => plan(cwd), /Stryker stability/);
});

test('promote unchanged 0.3.0 once, then resume conventional bumps', (t) => {
  const { cwd, git, commit } = fixture(t);
  // Seed the isolated fixture from the real release in the local checkout.
  const tag = 'stryker-mutator-0.3.0';
  git(
    'fetch',
    '-q',
    '--no-tags',
    path.resolve(__dirname, '../..'),
    'refs/tags/' + tag
  );
  git('checkout', '-q', '--detach', 'FETCH_HEAD');
  git('tag', tag);
  git('tag', 'graphql-mesh-1.1.3');
  commit('docs: stability milestone', 'graphql-mesh/README.md');
  const first = plan(cwd);
  assert.deepEqual(
    first.packages.map((p) => [p.bump, p.version]),
    [
      [null, '1.1.3'],
      ['major', '1.0.0'],
    ]
  );
  assert.match(first.packages[1].notes, /0.3.0/);
  assert.deepEqual(plan(cwd), first);
  commit('chore: unexpected change', 'stryker-mutator/src/b.ts');
  assert.throws(() => plan(cwd), /Stryker stability/);
  git('checkout', '-q', '--detach', first.sha);
  git('tag', 'stryker-mutator-1.0.0');
  commit('docs: unrelated', 'graphql-mesh/README.md');
  assert.deepEqual(
    plan(cwd).packages.map((p) => p.bump),
    [null, null]
  );
  commit('fix: normal patch', 'stryker-mutator/src/b.ts');
  assert.equal(plan(cwd).packages[1].version, '1.0.1');
  commit('feat!: incompatible', 'stryker-mutator/src/b.ts');
  assert.throws(() => plan(cwd), /Breaking/);
});

test('only completed successful upstream pushes at the tested SHA qualify', () => {
  const run = {
    head_repository: { full_name: 'DiogoVCS/nx-workspace-plugins' },
    head_sha: 'a',
    event: 'push',
    head_branch: 'main',
    status: 'completed',
    conclusion: 'success',
  };
  assert.ok(green([run], 'a'));
  for (const change of [
    { event: 'pull_request' },
    { head_sha: 'b' },
    { head_branch: 'fork' },
    { head_repository: null },
    { status: 'queued' },
  ])
    assert.ok(!green([{ ...run, ...change }], 'a'));
  assert.throws(() => green([{ ...run, conclusion: 'cancelled' }], 'a'));
});
test('registry retries require identical bytes and reject drift', () => {
  const p = { previous: '0.2.7', version: '0.3.0', integrity: 'abc' };
  const data = {
    'dist-tags': { latest: p.previous },
    versions: { '0.2.7': {} },
  };
  assert.equal(registryState(p, data), 'pending');
  assert.throws(() =>
    registryState(p, { ...data, versions: { ...data.versions, '1.0.0': {} } })
  );
  data.versions[p.version] = { dist: { integrity: 'abc' } };
  data['dist-tags'].latest = p.version;
  assert.equal(registryState(p, data), 'published');
  assert.throws(() => registryState({ ...p, integrity: 'wrong' }, data));
});
test('candidate mode fails closed on modified archive or manifest', (t) => {
  const { cwd } = fixture(t);
  const file = path.join(cwd, 'test.tgz');
  const manifest = path.join(cwd, 'plan.json');
  fs.writeFileSync(file, 'bytes');
  fs.writeFileSync(
    manifest,
    JSON.stringify({
      sha: process.env.GITHUB_SHA,
      packages: [{ project: 'test', integrity: integrity(file) }],
    })
  );
  const old = process.env;
  process.env = { ...old, CANDIDATE_DIR: cwd, PLAN_HASH: integrity(manifest) };
  t.after(() => {
    process.env = old;
  });
  const install = () =>
    installArchive('test', path.join(cwd, 'packages'), () => assert.fail());
  assert.equal(install(), 'test.tgz');
  fs.appendFileSync(file, 'corrupt');
  assert.throws(install);
  fs.appendFileSync(manifest, ' ');
  assert.throws(install);
});
test('retry after npm success repairs a missing GitHub release without duplicating it', () => {
  const { release } = require('./publish.cjs');
  const p = {
    project: 'graphql-mesh',
    version: '1.1.1',
    integrity: 'hash',
    notes: 'fix',
  };
  const tag = 'graphql-mesh-1.1.1';
  const sha = 'a'.repeat(40);
  const ref = { ref: 'refs/tags/' + tag, object: { sha } };
  let created = false,
    attempts = 0;
  const request = (endpoint, ...args) => {
    if (endpoint.startsWith('git/matching-refs')) return attempts ? [ref] : [];
    if (endpoint.startsWith('releases?'))
      return created ? [{ tag_name: tag }] : [];
    if (endpoint === 'releases') {
      assert.ok(args.includes('target_commitish=' + sha));
      if (!attempts++) throw Error('response lost after tag creation');
      created = true;
      return { tag_name: tag, html_url: 'local' };
    }
    if (endpoint.startsWith('git/ref/')) return ref;
    assert.fail(endpoint);
  };
  assert.equal(
    registryState(p, {
      'dist-tags': { latest: p.version },
      versions: { [p.version]: { dist: { integrity: 'hash' } } },
    }),
    'published'
  );
  assert.throws(() => release(p, request, sha), /response lost/);
  release(p, request, sha);
  release(p, request, sha);
  assert.equal(attempts, 2);
  assert.throws(() => release(p, request, 'b'.repeat(40)), /Conflicting tag/);
});

test('main advances after the first npm publish, only the verified ancestor is finalized', async () => {
  const { ancestor } = require('./publish.cjs');
  const list = [
    { project: 'mesh', bump: 'patch' },
    { project: 'stryker', bump: 'minor' },
  ];
  let head = 'tested';
  const published = [],
    released = new Set();
  const ops = {
    ...clock(),
    verify: (p) => p.project,
    state: async (p) =>
      published.includes(p.project) ? 'published' : 'pending',
    current: () => assert.equal(head, 'tested', 'stale checkout'),
    publish: async (p) => {
      published.push(p.project);
      head = 'new';
    },
    ancestor: () =>
      ancestor(() => ({ merge_base_commit: { sha: 'tested' } }), 'tested'),
    release: (p) => released.add(p.project),
  };
  await assert.rejects(processPackages('npm', list, ops), /stale checkout/);
  await assert.rejects(processPackages('github', list, ops), AggregateError);
  assert.deepEqual([...released], ['mesh']);
  await assert.rejects(processPackages('npm', list, ops), /stale checkout/);
  assert.deepEqual(published, ['mesh']);
  assert.throws(
    () =>
      ancestor(() => ({ merge_base_commit: { sha: 'unrelated' } }), 'tested'),
    /outside main/
  );
});
test('partial npm failure, mismatched bytes and independent retry', async () => {
  const list = [
    { project: 'mesh', bump: 'patch' },
    { project: 'stryker', bump: 'minor' },
  ];
  const published = [],
    released = [];
  const ops = {
    ...clock(),
    verify: (p) => p.project,
    state: async (p) =>
      published.includes(p.project) ? 'published' : 'pending',
    current: () => {},
    publish: async (p) => {
      if (p.project === 'stryker') throw Error('missing OIDC');
      published.push(p.project);
    },
    ancestor: () => {},
    release: (p) => released.push(p.project),
  };
  await assert.rejects(processPackages('npm', list, ops), /missing OIDC/);
  await assert.rejects(processPackages('github', list, ops), AggregateError);
  assert.deepEqual(released, ['mesh']);
  ops.publish = async (p) => published.push(p.project);
  await processPackages('npm', list, ops);
  assert.deepEqual(published, ['mesh', 'stryker']);
  ops.state = async (p) => {
    if (p.project === 'mesh') throw Error('Published bytes differ');
    return 'published';
  };
  await assert.rejects(processPackages('github', list, ops), AggregateError);
  assert.deepEqual(released, ['mesh', 'stryker']);
});

test('npm diagnostics expose only fixed failure categories and allowed statuses', () => {
  const publishArchive = require('./npm.cjs');
  const secret = 'eyJprivate.payload.signature';
  const inputs = {
    ACTIONS_ID_TOKEN_REQUEST_URL: 'https://example.invalid/?secret=' + secret,
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: secret,
  };
  const exchange =
    'https://registry.npmjs.org/-/npm/v1/oidc/token/exchange/package/@diogovcs%2fgraphql-mesh';
  for (const [line, expected] of [
    [
      'npm http fetch GET https://example.invalid/?secret=' +
        secret +
        '&audience=npm%3Aregistry.npmjs.org 401 123ms\n',
      'GitHub OIDC request HTTP 401',
    ],
    ['npm verbose oidc Failure with message:', 'OIDC client failure'],
    ['npm http fetch POST 403 ' + exchange, 'npm OIDC exchange HTTP 403'],
    ['npm http fetch POST 999 ' + exchange, 'npm publish failed'],
    [
      'npm verbose oidc Failed to fetch id_token from GitHub: invalid response',
      'GitHub OIDC token request failed',
    ],
    [
      'npm verbose oidc Failed token exchange request with body message:',
      'npm OIDC exchange failed',
    ],
    [
      'npm verbose oidc Failed because token exchange was missing the token in the response body',
      'npm OIDC exchange missing token',
    ],
    [
      'npm verbose oidc Successfully retrieved and set token',
      'npm publish failed after OIDC exchange',
    ],
    ['npm error code ENEEDAUTH', 'npm authentication failed at unknown stage'],
    ['unknown', 'npm publish failed'],
  ]) {
    const run = () => ({
      status: 1,
      stderr: line + ' ' + secret + '\n::error::' + secret,
      stdout: secret,
    });
    assert.throws(
      () => publishArchive('candidate.tgz', run, inputs),
      (error) => {
        assert.equal(error.message, expected);
        assert.ok(!error.stack.includes(secret));
        assert.equal(error.cause, undefined);
        return true;
      }
    );
  }
  assert.throws(
    () => publishArchive('x', () => assert.fail(), {}),
    /request inputs missing/
  );
  for (const run of [
    () => {
      throw Error(secret);
    },
    () => ({ status: null, error: Error(secret) }),
  ]) {
    assert.throws(() => publishArchive('x', run, inputs), {
      message: 'npm process failed',
    });
  }
  publishArchive(
    'candidate.tgz',
    (cmd, args, opts) => {
      assert.equal(cmd, 'npm');
      assert.deepEqual(args.slice(0, 2), ['publish', 'candidate.tgz']);
      for (const flag of [
        '--ignore-scripts',
        '--provenance',
        '--logs-max=0',
        '--loglevel=verbose',
        '--registry=https://registry.npmjs.org/',
      ])
        assert.ok(args.includes(flag));
      assert.deepEqual(opts.stdio, ['ignore', 'ignore', 'pipe']);
      return { status: 0, stderr: secret };
    },
    inputs
  );
});

function clock() {
  let time = 0;
  return {
    now: () => time,
    sleep(ms) {
      assert.ok(ms > 0 && ms <= 30000);
      time += ms;
    },
  };
}

const candidate = {
  project: 'graphql-mesh',
  previous: '1.1.1',
  version: '1.1.2',
  bump: 'patch',
  integrity: 'expected',
};
function registry({
  exact = false,
  listed = false,
  latest = false,
  integrity = 'expected',
  status,
} = {}) {
  const p = candidate;
  const name = '@diogovcs/' + p.project;
  const previous = { name, version: p.previous };
  const entry = { name, version: p.version, dist: { integrity } };
  const versions = { [p.previous]: previous };
  if (listed) versions[p.version] = entry;
  const metadata = {
    name,
    versions,
    'dist-tags': { latest: latest ? p.version : p.previous },
  };
  return state(p, async (url, options) => {
    assert.equal(options.cache, 'no-store');
    const suffix = url.split('/').pop();
    if (status) return { ok: false, status };
    if (suffix === p.version && !exact) return { ok: false, status: 404 };
    const data =
      suffix === p.version
        ? entry
        : suffix === 'latest'
        ? latest
          ? entry
          : previous
        : metadata;
    return { ok: true, json: async () => data };
  });
}
const visible = { exact: true, listed: true, latest: true };
function simulation() {
  return {
    ...clock(),
    verify: () => 'tested.tgz',
    current: () => {},
    ancestor: () => {},
    publications: 0,
    releases: 0,
    publish() {
      this.publications++;
    },
    release() {
      this.releases++;
    },
  };
}
test('one publish survives delayed version visibility and five minutes of stale metadata', async () => {
  const ops = simulation();
  ops.state = () =>
    registry({
      exact: ops.now() >= 90000,
      listed: ops.now() >= 310000,
      latest: ops.now() >= 340000,
    });
  await processPackages('npm', [candidate], ops);
  assert.equal(ops.publications, 1);
  assert.ok(ops.now() >= 340000 && ops.now() <= 420000);
});
test('existing bytes or partial metadata never trigger a second publication', async () => {
  for (const partial of [
    { exact: true },
    { listed: true },
    { latest: true },
    { exact: true, listed: true },
    {},
  ]) {
    const ops = simulation();
    ops.retry = true;
    ops.state = () => registry(ops.now() >= 110000 ? visible : partial);
    await processPackages('npm', [candidate], ops);
    assert.equal(ops.publications, 0);
    assert.ok(ops.now() >= 110000);
  }
});
test('finalization waits independently for the expected latest tag', async () => {
  const ops = simulation();
  ops.state = () =>
    registry(ops.now() >= 95000 ? visible : { exact: true, listed: true });
  await processPackages('github', [candidate], ops);
  assert.equal(ops.releases, 1);
  assert.equal(ops.publications, 0);
});
test('visibility timeout fails closed even if the exact version disappears', async () => {
  for (const retry of [false, true]) {
    const ops = simulation();
    ops.retry = retry;
    ops.state = () => registry({ exact: retry && ops.now() === 0 });
    await assert.rejects(processPackages('npm', [candidate], ops), /Timed out/);
    assert.equal(ops.publications, retry ? 0 : 1);
    assert.equal(ops.now(), 420000);
  }
});
test('authorization and integrity failures stop immediately', async () => {
  for (const response of [
    { status: 401 },
    { status: 403 },
    { exact: true, integrity: 'wrong' },
    { listed: true, integrity: 'wrong' },
    { latest: true, integrity: 'wrong' },
  ]) {
    const ops = simulation();
    ops.state = () => registry(response);
    await assert.rejects(
      processPackages('npm', [candidate], ops),
      /Registry HTTP|Published bytes differ/
    );
    assert.equal(ops.now(), 0);
    assert.equal(ops.publications, 0);
  }
});

test('a retry waits for consistent absence before publishing once', async () => {
  const ops = simulation();
  ops.retry = true;
  ops.state = () => registry(ops.publications ? visible : {});
  await processPackages('npm', [candidate], ops);
  assert.equal(ops.now(), 420000);
  assert.equal(ops.publications, 1);
});
