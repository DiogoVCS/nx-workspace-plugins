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
function registryState(p, metadata) {
  const latest = metadata['dist-tags'].latest;
  const existing = metadata.versions[p.version];
  if (existing) {
    assert.equal(
      existing.dist.integrity,
      p.integrity,
      'Published bytes differ'
    );
    assert.equal(latest, p.version, 'Unexpected latest tag');
    return 'published';
  }
  assert.equal(latest, p.previous, 'Registry baseline drift');
  assert.ok(metadata.versions[latest]);
  for (const v of Object.keys(metadata.versions)) {
    if (!/^\d+\.\d+\.\d+$/.test(v)) continue;
    const parts = v.split('.').map(Number);
    const base = p.previous.split('.').map(Number);
    const index = parts.findIndex((n, i) => n !== base[i]);
    if (index >= 0)
      assert.ok(parts[index] < base[index], 'Newer stable version exists');
  }
  return 'pending';
}
async function state(p) {
  const res = await fetch(
    'https://registry.npmjs.org/@diogovcs%2f' + p.project,
    { cache: 'no-store', signal: AbortSignal.timeout(30000) }
  );
  assert.ok(res.ok, 'Registry HTTP ' + res.status);
  return registryState(p, await res.json());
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
  for (const p of list) {
    const file = path.join(env.CANDIDATE_DIR, p.project + '.tgz');
    assert.equal(integrity(file), p.integrity);
    if (!p.bump) continue;
    current();
    const status = await state(p);
    if (mode === 'github') {
      assert.equal(status, 'published');
      release(p);
    } else if (status === 'pending') {
      execFileSync(
        'npm',
        [
          'publish',
          file,
          '--access=public',
          '--provenance',
          '--ignore-scripts',
          '--registry=https://registry.npmjs.org/',
        ],
        { stdio: 'inherit' }
      );
      for (let i = 0; i < 12 && (await state(p)) !== 'published'; i++)
        await delay(5000);
      assert.equal(await state(p), 'published');
    }
  }
}
module.exports = { green, registryState, release };
if (require.main === module)
  main(process.argv[2]).catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
