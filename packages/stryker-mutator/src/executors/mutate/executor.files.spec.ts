import { ExecutorContext } from '@nrwl/devkit';
import { execSync } from 'child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import executor from './executor';

jest.mock('child_process', () => ({ execSync: jest.fn() }));

describe('Mutate Executor Jest config files', () => {
  let root: string;
  let js: string;
  let ts: string;
  const original = 'module.exports = { displayName: "original" };\n';

  const run = () =>
    executor(
      { strykerConfig: 'stryker.config.cjs', incremental: false, mutate: '' },
      { root } as ExecutorContext
    );

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'stryker workspace '));
    js = join(root, 'jest.config.js');
    ts = join(root, 'jest.config.ts');
    writeFileSync(
      join(root, 'stryker.config.cjs'),
      'module.exports = { jest: { configFile: "./jest.config.js" } };'
    );
    jest.mocked(execSync).mockReset();
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('uses the same physical workspace for the runner and config through an alias', async () => {
    const workspace = join(root, 'physical workspace');
    const alias = join(root, 'RUNNER~1');
    mkdirSync(workspace);
    symlinkSync(workspace, alias, 'junction');
    const config = 'stryker.config.cjs';
    writeFileSync(join(workspace, config), 'module.exports = {};');

    await executor({ strykerConfig: config, incremental: false, mutate: '' }, {
      root: alias,
    } as ExecutorContext);

    const canonical = realpathSync.native(workspace);
    expect(execSync).toHaveBeenCalledWith(
      `npx stryker run "${join(canonical, config)}"`,
      expect.objectContaining({ cwd: canonical })
    );
  });

  it.each([true, false])(
    'preserves existing JavaScript with TypeScript present = %s',
    async (withTs) => {
      writeFileSync(js, original);
      if (withTs) writeFileSync(ts, 'export default {};');
      let duringRun: string;
      jest.mocked(execSync).mockImplementation(() => {
        duringRun = readFileSync(js, 'utf8');
        return Buffer.alloc(0);
      });

      expect(await run()).toEqual({ success: true });
      expect(duringRun).toBe(original);
      expect(readFileSync(js, 'utf8')).toBe(original);
    }
  );

  it.each([true, false])(
    'removes generated JavaScript after runner success = %s',
    async (success) => {
      writeFileSync(ts, 'export default { verbose: true };');
      let duringRun: string;
      jest.mocked(execSync).mockImplementation(() => {
        duringRun = readFileSync(js, 'utf8');
        if (!success) throw new Error('stryker failed');
        return Buffer.alloc(0);
      });

      expect(await run()).toEqual({ success });
      expect(duringRun).toContain('module.exports = { verbose: true };');
      expect(existsSync(js)).toBe(false);
    }
  );
});
