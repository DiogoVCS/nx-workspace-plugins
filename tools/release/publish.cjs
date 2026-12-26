// No project dependencies, lifecycle scripts or builds in either privileged job.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { manifest, integrity } = require('./archive.cjs');
const env = process.env;
const repo = 'DiogoVCS/nx-workspace-plugins';
function api(endpoint, ...args) {
  return JSON.parse(
    execFileSync('gh', ['api', 'repos/' + repo + '/' + endpoint, ...args], {
      encoding: 'utf8',
    })
  );
}
function current() {
  assert.equal(
    api('git/ref/heads/main').object.sha,
    env.GITHUB_SHA,
    'Superseded main SHA'
  );
}
function green(runs, sha) {
  const run = runs.find(
    (r) =>
      r.head_sha === sha &&
      r.head_branch === 'main' &&
      r.event === 'push' &&
      r.head_repository?.full_name === repo
  );
  if (!run || run.status !== 'completed') return false;
  assert.equal(run.conclusion, 'success', run.html_url);
  return true;
}
async function gates() {
  for (let i = 0; i < 120; i++) {
    current();
    if (
      ['main.yml', 'codeql-analysis.yml'].every((name) =>
        green(
          api(
            'actions/workflows/' +
              name +
              '/runs?branch=main&event=push&head_sha=' +
              env.GITHUB_SHA
          ).workflow_runs,
          env.GITHUB_SHA
        )
      )
    )
      return;
    await delay(30000);
  }
  throw Error('Timed out waiting for Main and CodeQL');
}
function checkTag(p, version) {
  assert.ok(
    version === p.previous || version === p.version,
    'Registry baseline drift'
  );
}
function checkBytes(p, entry) {
  assert.ok(entry?.dist?.integrity === p.integrity, 'Published bytes differ');
}
function registryState(p, metadata) {
  const tag = metadata['dist-tags'].latest;
  const listed = metadata.versions[p.version];
  checkTag(p, tag);
  if (listed) checkBytes(p, listed);
  // Don't let a lagging latest tag hide an unrelated newer stable release.
  for (const v of Object.keys(metadata.versions)) {
    if (v === p.version || !/^\d+\.\d+\.\d+$/.test(v)) continue;
    const parts = v.split('.').map(Number);
    const base = p.previous.split('.').map(Number);
    const index = parts.findIndex((n, i) => n !== base[i]);
    if (index >= 0)
      assert.ok(parts[index] < base[index], 'Newer stable version exists');
  }
  if (listed && tag === p.version) return 'published';
  if (listed || tag === p.version) return 'propagating';
  assert.ok(metadata.versions[p.previous], 'Missing registry baseline');
  return 'pending';
}

async function state(p, request = fetch) {
  const url = 'https://registry.npmjs.org/@diogovcs%2f' + p.project;
  async function read(suffix) {
    const res = await request(url + suffix, {
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    }).catch(() => {
      throw Error('Registry request failed');
    });
    if (res.status === 404 && suffix === '/' + p.version) return null;
    assert.ok(res.ok, 'Registry HTTP ' + res.status);
    const data = await res.json().catch(() => {
      throw Error('Invalid registry response');
    });
    assert.ok(
      data?.name === '@diogovcs/' + p.project,
      'Unexpected registry package'
    );
    return data;
  }
  const [metadata, exact, latest] = await Promise.all([
    read(''),
    read('/' + p.version),
    read('/latest'),
  ]);
  assert.ok(
    !exact || exact.version === p.version,
    'Unexpected registry version'
  );
  if (exact) checkBytes(p, exact);
  checkTag(p, latest.version);
  if (latest.version === p.version) checkBytes(p, latest);
  const listing = registryState(p, metadata);
  if (listing === 'published' && exact && latest.version === p.version)
    return 'published';
  if (listing === 'pending' && !exact && latest.version === p.previous)
    return 'pending';
  return 'propagating';
}

// The package document can be cached for 300 seconds. Only repeat reads.
// Once any endpoint sees the version, never return to the publish path.
async function visibility(p, ops, preflight) {
  const { now = Date.now, sleep = delay } = ops;
  const deadline = now() + 7 * 60 * 1000;
  let interval = 5000;
  let mayPublish = preflight;
  for (;;) {
    const status = await ops.state(p);
    if (status === 'published') return status;
    if (status !== 'pending') mayPublish = false;
    const remaining = deadline - now();
    if (mayPublish && (!ops.retry || remaining <= 0)) return 'pending';
    if (remaining <= 0)
      throw Error('Timed out verifying npm version, integrity and latest tag');
    await sleep(Math.min(interval, remaining));
    interval = Math.min(interval * 2, 30000);
  }
}
function release(p, request = api, sha = env.GITHUB_SHA) {
  const tag = p.project + '-' + p.version;
  const refs = request('git/matching-refs/tags/' + tag);
  const ref = refs.find((r) => r.ref === 'refs/tags/' + tag);
  if (ref) {
    assert.equal(ref.object.sha, sha, 'Conflicting tag');
    const previous = request('releases?per_page=100').find(
      (r) => r.tag_name === tag
    );
    if (previous) {
      assert.ok(!previous.draft && !previous.prerelease);
      return;
    }
  }
  const created = request(
    'releases',
    '-f',
    'tag_name=' + tag,
    '-f',
    'target_commitish=' + sha,
    '-f',
    'name=' + tag,
    '-f',
    'body=' + p.notes
  );
  assert.equal(created.tag_name, tag);
  assert.equal(request('git/ref/tags/' + tag).object.sha, sha);
  console.log(created.html_url);
}
async function main(mode) {
  assert.equal(env.GITHUB_REPOSITORY, repo);
  assert.equal(env.GITHUB_EVENT_NAME, 'push');
  assert.equal(env.GITHUB_REF, 'refs/heads/main');
  assert.match(env.GITHUB_SHA, /^[a-f0-9]{40}$/);
  if (mode === 'gate') return gates();
  assert.ok(['npm', 'github'].includes(mode));
  assert.ok(env.PLAN_HASH);
  const list = manifest(env.CANDIDATE_DIR).packages;
  assert.deepEqual(
    list.map((p) => p.project),
    ['graphql-mesh', 'stryker-mutator']
  );
  await processPackages(mode, list, {
    verify(p) {
      const file = path.join(env.CANDIDATE_DIR, p.project + '.tgz');
      assert.equal(integrity(file), p.integrity);
      return file;
    },
    state,
    retry: Number(env.GITHUB_RUN_ATTEMPT) > 1,
    current,
    publish: (p, file) => require('./npm.cjs')(file),
    ancestor,
    release,
  });
}
function ancestor(request = api, sha = env.GITHUB_SHA) {
  const comparison = request('compare/' + sha + '...main?per_page=1');
  assert.equal(
    comparison.merge_base_commit.sha,
    sha,
    'Tested commit is outside main history'
  );
}
async function processPackages(mode, list, ops) {
  const failures = [];
  for (const p of list) {
    if (!p.bump) continue;
    try {
      const file = ops.verify(p);
      const status = await visibility(p, ops, mode === 'npm');
      if (mode === 'github') {
        assert.equal(status, 'published', 'No verified npm publication');
        ops.ancestor();
        ops.release(p);
      } else if (status === 'pending') {
        ops.current();
        await ops.publish(p, file);
        await visibility(p, ops, false);
      }
    } catch (error) {
      if (mode !== 'github') throw error;
      failures.push(
        new Error(p.project + ': ' + error.message, { cause: error })
      );
    }
  }
  if (failures.length)
    throw new AggregateError(failures, 'Incomplete GitHub releases');
}
module.exports = {
  green,
  registryState,
  state,
  release,
  ancestor,
  processPackages,
};
if (require.main === module)
  main(process.argv[2]).catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
