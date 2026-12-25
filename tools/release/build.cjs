// Run only on a disposable Linux checkout. No credentials or remote writes.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { integrity } = require('./archive.cjs');
const plan = require('./plan.cjs')();
const dir = process.env.CANDIDATE_DIR;
fs.mkdirSync(dir);
const nx = (...args) =>
  execFileSync('node_modules/.bin/nx', [...args, '--skip-nx-cache'], {
    encoding: 'utf8',
  });
for (const p of plan.packages) {
  if (p.bump) {
    const result = nx(
      'run',
      p.project + ':version',
      '--releaseAs=' + p.bump,
      '--dryRun',
      '--push=false'
    );
    assert.ok(
      result.includes('Calculated new version "' + p.version + '".'),
      result
    );
  }
  const file = 'packages/' + p.project + '/package.json';
  const pkg = JSON.parse(fs.readFileSync(file));
  assert.equal(pkg.name, '@diogovcs/' + p.project);
  assert.ok(require('semver').lte(pkg.version, p.previous));
  pkg.version = p.version;
  fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
}
console.log(nx('run-many', '--target=build', '--all'));
for (const p of plan.packages) {
  const dist = path.resolve('dist/packages', p.project);
  const [archive] = JSON.parse(
    execFileSync('npm', ['pack', dist, '--ignore-scripts', '--json'], {
      cwd: dir,
    })
  );
  assert.equal(archive.version, p.version);
  assert.equal(archive.name, '@diogovcs/' + p.project);
  const file = path.join(dir, p.project + '.tgz');
  fs.renameSync(path.join(dir, archive.filename), file);
  p.integrity = integrity(file);
}
const file = path.join(dir, 'plan.json');
fs.writeFileSync(file, JSON.stringify(plan, null, 2));
console.log(plan);
if (process.env.GITHUB_OUTPUT)
  fs.appendFileSync(
    process.env.GITHUB_OUTPUT,
    'hash=' +
      integrity(file) +
      '\nrelease=' +
      plan.packages.some((p) => p.bump) +
      '\n'
  );
