const assert = require('node:assert/strict');
const fs = require('node:fs');
require('../../workspace.cjs')(
  'stryker-mutator',
  ({ write, read, file, json, nx, fail }) => {
    const root = 'apps/team/api';
    for (const [name, dir] of [
      ['api', root],
      ['other', 'apps/other'],
      ['web', 'apps/web'],
      ['service', 'apps/service'],
      ['worker', 'apps/worker'],
    ]) {
      write(dir + '/project.json', {
        name,
        root: dir,
        sourceRoot: dir + '/src',
        targets: {},
      });
    }
    const generator = '@diogovcs/stryker-mutator:stryker-mutator';
    nx('g', generator, 'api,other', '--interactive=false');
    for (const dir of [root, 'apps/other']) {
      assert.equal(
        json(dir + '/project.json').targets.mutate.options.strykerConfig,
        dir + '/stryker.config.js'
      );
      assert.equal(
        require(file(dir + '/stryker.config.js')).jest.configFile,
        './' + dir + '/jest.config.js'
      );
    }
    for (const [name, preset] of [
      ['web', 'angular'],
      ['service', 'nestjs'],
      ['worker', 'node'],
    ]) {
      nx(
        'generate',
        generator,
        name,
        '--preset=' + preset,
        '--interactive=false'
      );
      const dir = 'apps/' + name;
      const generated = require(file(dir + '/stryker.config.js'));
      assert.equal(generated.packageManager, 'npm');
      assert.equal(generated.jest.configFile, './' + dir + '/jest.config.js');
      assert.equal(
        generated.mutate.includes('!./' + dir + '/src/environments/**/*'),
        preset !== 'node'
      );
      if (preset === 'angular') {
        assert.equal(generated.jest.config.testEnvironment, 'jsdom');
        assert.ok(generated.mutate.includes('!./apps/web/src/polyfills.ts'));
      } else {
        assert.equal(generated.buildCommand, 'nx build ' + name);
      }
    }
    fail(
      /invalid|allowed|enum|choices/i,
      'g',
      generator,
      'api',
      '--preset=invalid',
      '--interactive=false'
    );
    const js = root + '/jest.config.js';
    const ts = root + '/jest.config.ts';
    const config = root + '/stryker.config.js';
    write(root + '/src/value.js', 'module.exports = [true,false];');
    write(
      root + '/src/value.test.js',
      "test('first',()=>expect(require('./value')[0]).toBe(true))"
    );
    write(ts, "export default {testEnvironment:'node'};");
    const options = {
      testRunner: 'jest',
      jest: {
        projectType: 'custom',
        configFile: './' + js,
        enableFindRelatedTests: false,
      },
      plugins: ['@stryker-mutator/jest-runner'],
      coverageAnalysis: 'off',
      concurrency: 1,
      reporters: ['json', 'clear-text'],
      mutate: ['missing.js'],
      incrementalFile: 'incremental.json',
    };
    const save = () =>
      write(config, 'module.exports = ' + JSON.stringify(options));
    save();
    const args = ['run', 'api:mutate', '--mutate=' + root + '/src/value.js'];
    nx(...args, '--incremental');
    assert.ok(!fs.existsSync(file(js)));
    assert.ok(json('incremental.json').files);
    const report = json('reports/mutation/mutation.json');
    assert.deepEqual(Object.keys(report.files), [root + '/src/value.js']);
    const statuses = Object.values(report.files)[0].mutants.map(
      (m) => m.status
    );
    for (const status of ['Killed', 'Survived'])
      assert.ok(statuses.includes(status), JSON.stringify(report));
    options.thresholds = { high: 100, low: 100, break: 100 };
    save();
    fail(/threshold|breaking point/i, ...args);
    assert.ok(!fs.existsSync(file(js)));
    fs.unlinkSync(file(ts));
    const original = 'module.exports = {};';
    write(js, original);
    delete options.thresholds;
    save();
    nx(...args);
    assert.equal(read(js), original);

    // Read the actual workspace files from inside Jest, even when Stryker
    // runs tests in a sandbox. Distinct contents catch temporary overwrites.
    const configs = [
      [file(js), '// user JS\r\nmodule.exports = { verbose: false };\r\n'],
      [file(ts), '// user TS\nexport default { verbose: true };\n'],
    ];
    for (const [path, contents] of configs) fs.writeFileSync(path, contents);
    const marker = file('checked-jest-configs.txt');
    write(
      root + '/src/configs.test.js',
      `const fs = require('fs');
test('both user configs survive during mutation testing', () => {
  for (const [path, contents] of ${JSON.stringify(configs)}) {
    expect(fs.readFileSync(path)).toEqual(Buffer.from(contents));
  }
  fs.writeFileSync(${JSON.stringify(marker)}, 'checked');
});
`
    );
    function assertPreserved() {
      assert.equal(fs.readFileSync(marker, 'utf8'), 'checked');
      fs.unlinkSync(marker);
      for (const [path, contents] of configs)
        assert.deepEqual(fs.readFileSync(path), Buffer.from(contents));
    }
    nx(...args);
    assertPreserved();
    options.thresholds = { high: 100, low: 100, break: 100 };
    save();
    fail(/threshold|breaking point/i, ...args);
    assertPreserved();

    fail(
      /missing.config.js/,
      'run',
      'api:mutate',
      '--strykerConfig=missing.config.js'
    );
    require('./react.cjs')({ nx, write, json, file });
  }
);
