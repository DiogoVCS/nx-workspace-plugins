import { execSync } from 'child_process';

import executor, { startEnvironment } from './executor';
import { StartExecutorSchema } from './schema';
import { readEnvFile } from '../../utils/env-file';

jest.mock('child_process', () => ({
  execSync: jest.fn(),
}));

jest.mock('../../utils/env-file', () => ({
  readEnvFile: jest.fn(),
}));

const mockedExecSync = jest.mocked(execSync);
const mockedReadEnvFile = jest.mocked(readEnvFile);

describe('Start Executor', () => {
  const options: StartExecutorSchema = {
    meshYmlPath: 'apps/my-mesh/config',
    typescriptSupport: true,
  };

  const executedCommand = () => mockedExecSync.mock.calls[0][0];
  const executedOptions = () => mockedExecSync.mock.calls[0][1];

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('starts mesh from the build output when typescriptSupport is true', async () => {
    await executor(options);

    expect(executedCommand()).toBe(
      'mesh start --dir "dist/apps/my-mesh/config"'
    );
  });

  it('starts mesh from the source config when typescriptSupport is false', async () => {
    await executor({ ...options, typescriptSupport: false });

    expect(executedCommand()).toBe('mesh start --dir "apps/my-mesh/config"');
  });

  it('shows the command output in the terminal', async () => {
    await executor(options);

    expect(executedOptions()).toEqual(
      expect.objectContaining({ stdio: [0, 1, 2] })
    );
  });

  it('returns success: true when mesh starts', async () => {
    await expect(executor(options)).resolves.toEqual({ success: true });
  });

  it('returns success: false when mesh fails', async () => {
    mockedExecSync.mockImplementation(() => {
      throw new Error('mesh failed');
    });

    await expect(executor(options)).resolves.toEqual({ success: false });
  });

  it('does not read an env file when none is given', async () => {
    await executor(options);

    expect(mockedReadEnvFile).not.toHaveBeenCalled();
    expect(executedOptions()?.env).toBe(process.env);
  });

  describe('with an env file', () => {
    beforeEach(() => {
      mockedReadEnvFile.mockReturnValue({ KEY: 'VALUE', OTHER: 'with space' });
    });

    it('reads the env file it is given', async () => {
      await executor({ ...options, envFile: 'apps/my-mesh/.env' });

      expect(mockedReadEnvFile).toHaveBeenCalledWith('apps/my-mesh/.env');
    });

    it('passes the variables to mesh through env, so it works on Windows too', async () => {
      await executor({ ...options, envFile: 'apps/my-mesh/.env' });

      // `KEY=VALUE mesh start` only works in POSIX shells.
      expect(executedCommand()).toBe(
        'mesh start --dir "dist/apps/my-mesh/config"'
      );
      expect(executedOptions()?.env).toEqual(
        expect.objectContaining({ KEY: 'VALUE', OTHER: 'with space' })
      );
    });

    it('keeps the existing environment variables', async () => {
      await executor({ ...options, envFile: 'apps/my-mesh/.env' });

      const env = executedOptions().env;
      const pathKeys = (values: NodeJS.ProcessEnv) =>
        Object.keys(values).filter((key) =>
          process.platform === 'win32'
            ? key.toUpperCase() === 'PATH'
            : key === 'PATH'
        );
      const inherited = pathKeys(process.env);
      expect(inherited).toHaveLength(1);
      expect(pathKeys(env)).toEqual(inherited);
      expect(env[inherited[0]]).toBe(process.env.PATH);
    });

    it('does not change process.env', async () => {
      await executor({ ...options, envFile: 'apps/my-mesh/.env' });

      expect(process.env.KEY).toBeUndefined();
    });
  });
});

describe('start environment', () => {
  it.each(['Path', 'PATH'])(
    'preserves Windows %s and merges overrides without aliases',
    (key) => {
      const inherited = { [key]: 'C:\\tools', Other: 'keep' };
      expect(startEnvironment(inherited, {}, 'win32')).toEqual(inherited);
      const alternate = key === 'Path' ? 'PATH' : 'Path';
      expect(
        startEnvironment(
          inherited,
          { [alternate]: 'replacement', pAtH: 'last' },
          'win32'
        )
      ).toEqual({ [key]: 'last', Other: 'keep' });
      expect(inherited[key]).toBe('C:\\tools');
    }
  );

  it('keeps differently cased POSIX variables independent', () => {
    expect(
      startEnvironment({ PATH: '/bin', Path: 'old' }, { Path: 'new' }, 'linux')
    ).toEqual({ PATH: '/bin', Path: 'new' });
  });
});
