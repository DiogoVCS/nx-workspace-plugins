const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
function integrity(file) {
  return (
    'sha512-' +
    crypto.createHash('sha512').update(fs.readFileSync(file)).digest('base64')
  );
}
function manifest(dir) {
  const file = path.join(dir, 'plan.json');
  assert.ok(process.env.PLAN_HASH);
  assert.equal(integrity(file), process.env.PLAN_HASH);
  const data = JSON.parse(fs.readFileSync(file));
  if (process.env.GITHUB_SHA) assert.equal(data.sha, process.env.GITHUB_SHA);
  return data;
}
function installArchive(project, destination, pack) {
  const dir = process.env.CANDIDATE_DIR;
  if (!dir) {
    assert.ok(!process.env.PLAN_HASH, 'Candidate directory required');
    return pack();
  }
  const item = manifest(dir).packages.find((p) => p.project === project);
  const filename = project + '.tgz';
  const target = path.join(destination, filename);
  fs.copyFileSync(path.join(dir, filename), target);
  assert.equal(integrity(target), item.integrity);
  return filename;
}
module.exports = { integrity, manifest, installArchive };
