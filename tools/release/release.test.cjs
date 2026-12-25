const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const plan = require('./plan.cjs');
const { green, registryState } = require('./publish.cjs');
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
  const { processPackages, ancestor } = require('./publish.cjs');
  const list = [
    { project: 'mesh', bump: 'patch' },
    { project: 'stryker', bump: 'minor' },
  ];
  let head = 'tested';
  const published = [],
    released = new Set();
  const ops = {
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
  const { processPackages } = require('./publish.cjs');
  const list = [
    { project: 'mesh', bump: 'patch' },
    { project: 'stryker', bump: 'minor' },
  ];
  const published = [],
    released = [];
  const ops = {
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
