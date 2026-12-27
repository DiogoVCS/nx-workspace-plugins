const { execFileSync } = require('node:child_process');
const semver = require('semver');
const projects = ['graphql-mesh', 'stryker-mutator'];
function plan(cwd = process.cwd()) {
  const git = (...args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  const sha = git('rev-parse', 'HEAD');
  const packages = projects.map((project) => {
    const prefix = project + '-';
    const previous = git('tag', '--list', prefix + '*')
      .split('\n')
      .map((t) => t.slice(prefix.length))
      .filter((v) => /^\d+\.\d+\.\d+$/.test(v) && semver.valid(v))
      .sort(semver.rcompare)[0];
    if (!previous) throw Error('Missing release baseline for ' + project);
    const dir = 'packages/' + project + '/';
    let baseline = prefix + previous;
    // npm's Stryker 0.2.7 gitHead is a sibling of the release commit on main.
    if (
      baseline === 'stryker-mutator-0.2.7' &&
      git('rev-list', '-1', baseline) ===
        '9292d632f7cf3ef2b2758d75685434679f4a95fc'
    ) {
      const sibling = 'd1fbfdf7f8f7c817ca8611ead1efd3f0d9b1548b';
      git('diff', '--exit-code', baseline, sibling, '--', dir);
      baseline = sibling;
    }
    git('merge-base', '--is-ancestor', baseline, 'HEAD');
    const history = git(
      'rev-list',
      '--no-merges',
      baseline + '..HEAD',
      '--',
      dir
    );
    let bump = null;
    const notes = [];
    for (const id of history.split('\n').filter(Boolean)) {
      const paths = git(
        'diff-tree',
        '--root',
        '--no-commit-id',
        '--name-only',
        '-r',
        '-z',
        id,
        '--',
        dir
      )
        .split('\0')
        .filter(Boolean)
        .map((p) => p.slice(dir.length));
      if (
        !paths.some(
          (p) =>
            !/(^|\/)(__tests__|tests?|__fixtures__)\/|\.(spec|test)\.|\.md$|^test-migration\.cjs$|^jest\.config\.|^tsconfig\.spec\.json$/i.test(
              p
            )
        )
      )
        continue;
      const message = git('show', '-s', '--format=%B', id);
      const subject = message.split('\n')[0];
      if (
        /^\w+(?:\([^)]*\))?!:/.test(subject) ||
        /^BREAKING[ -]CHANGE:/m.test(message)
      )
        throw Error('Breaking change needs manual review: ' + id);
      const match = /^(feat|fix|perf)(?:\([^)]*\))?:\s+(.+)/.exec(subject);
      if (!match) continue;
      bump = match[1] === 'feat' ? 'minor' : bump || 'patch';
      notes.push('- ' + subject + ' (' + id.slice(0, 12) + ')');
    }
    // One reviewed stability milestone. The 1.0.0 tag retires this path.
    if (baseline === 'stryker-mutator-0.3.0') {
      if (
        git('rev-list', '-1', baseline) !==
          '77ca642338e4ed07a7302888da8b39bd647c4ec9' ||
        history ||
        git('diff', '--name-only', baseline, sha, '--', dir)
      )
        throw Error('Stryker stability promotion requires unchanged 0.3.0');
      bump = 'major';
      notes.push(
        '- First stable release of the tested 0.3.0 generator and executor API. ' +
          'The @nrwl/devkit 15.0.4 peer and supported toolchain are unchanged.'
      );
    }
    return {
      project,
      previous,
      bump,
      version: bump ? semver.inc(previous, bump) : previous,
      notes: notes.join('\n'),
    };
  });
  return { sha, packages };
}
module.exports = plan;
if (require.main === module) console.log(JSON.stringify(plan(), null, 2));
