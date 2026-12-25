import * as path from 'path';
import { execSync } from 'child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { ModuleKind, transpileModule } from 'typescript';
import { ExecutorContext } from '@nrwl/devkit';

import executor from './executor';
import { loadStrykerConfig } from './helper';
import { MutateExecutorSchema } from './schema';

jest.mock('child_process', () => ({
  execSync: jest.fn(),
}));

jest.mock('fs', () => ({
  existsSync: jest.fn(),
  realpathSync: { native: (root: string) => root },
  readFileSync: jest.fn(),
  writeFileSync: jest.fn(),
  rmSync: jest.fn(),
}));

jest.mock('typescript', () => ({
  transpileModule: jest.fn(),
  ModuleKind: {
    CommonJS: 1,
  },
}));

jest.mock('./helper', () => ({
  loadStrykerConfig: jest.fn(),
}));

const mockedExecSync = jest.mocked(execSync);
const mockedExistsSync = jest.mocked(existsSync);
const mockedReadFileSync = jest.mocked(readFileSync);
const mockedWriteFileSync = jest.mocked(writeFileSync);
const mockedRmSync = jest.mocked(rmSync);
const mockedTranspileModule = jest.mocked(transpileModule);
const mockedLoadStrykerConfig = jest.mocked(loadStrykerConfig);

// What `tsc` turns `export default {}` into for a jest.config.ts.
const TRANSPILED_JEST_CONFIG = [
  '"use strict";',
  'Object.defineProperty(exports, "__esModule", { value: true });',
  'exports.default = { displayName: "my-app" };',
].join('\n');

describe('Mutate Executor', () => {
  const context = { root: path.resolve('workspace-root') } as ExecutorContext;
  const strykerConfigPath = path.resolve(context.root, 'stryker.config.js');
  const jestConfigTsPath = path.resolve(context.root, 'jest.config.ts');
  const jestConfigJsPath = path.resolve(context.root, 'jest.config.js');

  const run = (options: Partial<MutateExecutorSchema> = {}) =>
    executor(
      {
        mutate: '',
        incremental: false,
        strykerConfig: '',
        ...options,
      },
      context
    );

  const executedCommand = (): string =>
    mockedExecSync.mock.calls[0][0] as string;

  beforeEach(() => {
    jest.resetAllMocks();
    mockedLoadStrykerConfig.mockResolvedValue({});
    mockedExistsSync.mockReturnValue(false);
  });

  describe('stryker command', () => {
    it('runs stryker with no extra flags by default', async () => {
      const output = await run();

      expect(output).toEqual({ success: true });
      expect(executedCommand()).toBe('npx stryker run');
      expect(mockedExecSync).toHaveBeenCalledWith(expect.any(String), {
        cwd: context.root,
        stdio: [0, 1, 2],
      });
    });

    it('lets stryker find its default config when no config is given', async () => {
      await run({ strykerConfig: '' });

      expect(mockedLoadStrykerConfig).not.toHaveBeenCalled();
      expect(executedCommand()).toBe('npx stryker run');
    });

    it('loads the config file relative to the workspace root', async () => {
      await run({ strykerConfig: './stryker.config.js' });

      expect(mockedLoadStrykerConfig).toHaveBeenCalledWith(strykerConfigPath);
      expect(executedCommand()).toBe(`npx stryker run "${strykerConfigPath}"`);
    });

    it('adds --incremental when incremental is true', async () => {
      await run({ incremental: true });

      expect(executedCommand()).toContain(' --incremental');
    });

    it('does not add --incremental when incremental is false', async () => {
      await run({ incremental: false });

      expect(executedCommand()).not.toContain('--incremental');
    });

    it('adds a quoted --mutate so the shell does not expand globs', async () => {
      await run({ mutate: './src/**/*.ts' });

      expect(executedCommand()).toContain(' --mutate "./src/**/*.ts"');
    });

    it('does not add --mutate when mutate is empty', async () => {
      await run({ mutate: '' });

      expect(executedCommand()).not.toContain('--mutate');
    });

    it('combines the config, --incremental and --mutate', async () => {
      await run({
        strykerConfig: './stryker.config.js',
        incremental: true,
        mutate: './src/app.ts',
      });

      expect(executedCommand()).toBe(
        `npx stryker run "${strykerConfigPath}" --incremental --mutate "./src/app.ts"`
      );
    });
  });

  describe('result', () => {
    it('returns success: false when stryker fails', async () => {
      mockedExecSync.mockImplementation(() => {
        throw new Error('stryker failed');
      });

      const output = await run();

      expect(output).toEqual({ success: false });
    });
  });

  describe('jest.config.ts in the stryker config', () => {
    beforeEach(() => {
      mockedLoadStrykerConfig.mockResolvedValue({
        jest: { configFile: './jest.config.ts' },
      });
      mockedExistsSync.mockImplementation((file) => file === jestConfigTsPath);
      mockedReadFileSync.mockReturnValue(
        Buffer.from('export default { displayName: "my-app" };')
      );
      mockedTranspileModule.mockReturnValue({
        outputText: TRANSPILED_JEST_CONFIG,
        diagnostics: [],
      });
    });

    it('skips transpilation when JavaScript already exists', async () => {
      mockedExistsSync.mockReturnValue(true);

      await run({ strykerConfig: './stryker.config.js' });

      expect(mockedTranspileModule).not.toHaveBeenCalled();
      expect(mockedExecSync).toHaveBeenCalledTimes(1);
      expect(mockedRmSync).not.toHaveBeenCalled();
    });

    it('does not clean up a file created by another writer', async () => {
      mockedWriteFileSync.mockImplementationOnce(() => {
        throw new Error('EEXIST');
      });

      await expect(
        run({ strykerConfig: './stryker.config.js' })
      ).rejects.toThrow('EEXIST');
      expect(mockedRmSync).not.toHaveBeenCalled();
      expect(mockedExecSync).not.toHaveBeenCalled();
    });

    it('transpiles jest.config.ts to a CommonJS jest.config.js', async () => {
      await run({ strykerConfig: './stryker.config.js' });

      expect(mockedExistsSync).toHaveBeenCalledWith(jestConfigTsPath);
      expect(mockedReadFileSync).toHaveBeenCalledWith(jestConfigTsPath);
      expect(mockedTranspileModule).toHaveBeenCalledWith(
        'export default { displayName: "my-app" };',
        { compilerOptions: { module: ModuleKind.CommonJS } }
      );

      expect(mockedWriteFileSync).toHaveBeenCalledTimes(1);
      const [writtenPath, writtenCode] = mockedWriteFileSync.mock.calls[0];
      expect(writtenPath).toBe(jestConfigJsPath);
      expect(writtenCode).toContain(
        'module.exports = { displayName: "my-app" };'
      );
      expect(writtenCode).not.toContain('exports.default');
      expect(writtenCode).not.toContain('Object.defineProperty');
      expect(writtenCode).not.toContain('"use strict";');
    });

    it('also accepts a configFile that points to jest.config.js', async () => {
      mockedLoadStrykerConfig.mockResolvedValue({
        jest: { configFile: './jest.config.js' },
      });

      await run({ strykerConfig: './stryker.config.js' });

      expect(mockedExistsSync).toHaveBeenCalledWith(jestConfigTsPath);
      expect(mockedWriteFileSync).toHaveBeenCalledWith(
        jestConfigJsPath,
        expect.any(String),
        { flag: 'wx' }
      );
    });

    it('deletes the generated jest.config.js after a successful run', async () => {
      const output = await run({ strykerConfig: './stryker.config.js' });

      expect(output).toEqual({ success: true });
      expect(mockedRmSync).toHaveBeenCalledWith(jestConfigJsPath, {
        force: true,
      });
    });

    it('deletes the generated jest.config.js when stryker fails', async () => {
      mockedExecSync.mockImplementation(() => {
        throw new Error('stryker failed');
      });

      const output = await run({ strykerConfig: './stryker.config.js' });

      expect(output).toEqual({ success: false });
      expect(mockedRmSync).toHaveBeenCalledWith(jestConfigJsPath, {
        force: true,
      });
    });

    it('creates jest.config.js before running stryker', async () => {
      await run({ strykerConfig: './stryker.config.js' });

      const writeOrder = mockedWriteFileSync.mock.invocationCallOrder[0];
      const execOrder = mockedExecSync.mock.invocationCallOrder[0];
      expect(writeOrder).toBeLessThan(execOrder);
    });
  });

  describe('without a jest.config.ts', () => {
    it('does not transpile or delete anything', async () => {
      mockedLoadStrykerConfig.mockResolvedValue({
        jest: { configFile: './jest.config.js' },
      });
      mockedExistsSync.mockReturnValue(false);

      const output = await run({ strykerConfig: './stryker.config.js' });

      expect(output).toEqual({ success: true });
      expect(mockedTranspileModule).not.toHaveBeenCalled();
      expect(mockedWriteFileSync).not.toHaveBeenCalled();
      expect(mockedRmSync).not.toHaveBeenCalled();
    });

    it('does not touch jest config files when the stryker config has no jest section', async () => {
      await run({ strykerConfig: './stryker.config.js' });

      expect(mockedExistsSync).not.toHaveBeenCalled();
      expect(mockedTranspileModule).not.toHaveBeenCalled();
      expect(mockedRmSync).not.toHaveBeenCalled();
    });
  });
});
