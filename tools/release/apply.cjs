const fs = require('node:fs');
const assert = require('node:assert/strict');
const { manifest } = require('./archive.cjs');
function apply({ packages }) {
  assert.deepEqual(
    packages.map((p) => p.project),
    ['graphql-mesh', 'stryker-mutator']
  );
  for (const p of packages) {
    const dir = 'packages/' + p.project + '/';
    const file = dir + 'package.json';
    const pkg = JSON.parse(fs.readFileSync(file));
    assert.equal(pkg.name, '@diogovcs/' + p.project);
    assert.ok(require('semver').lte(pkg.version, p.previous));
    pkg.version = p.version;
    fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
    if (p.bump) {
      const log = dir + 'CHANGELOG.md';
      const previous = fs
        .readFileSync(log, 'utf8')
        .replace(/^# Changelog\s*/, '');
      const link =
        'https://github.com/DiogoVCS/nx-workspace-plugins/releases/tag/' +
        p.project +
        '-' +
        p.version;
      fs.writeFileSync(
        log,
        '# Changelog\n\n## [' +
          p.version +
          '](' +
          link +
          ')\n\n' +
          p.notes +
          '\n\n' +
          previous
      );
    }
  }
}
module.exports = apply;
if (require.main === module) apply(manifest(process.env.CANDIDATE_DIR));
