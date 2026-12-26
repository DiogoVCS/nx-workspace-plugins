import { resolve } from 'path';
import { execSync } from 'child_process';
import { getPackageManagerCommand } from '@nrwl/devkit';
import { PackageManagerCommands } from 'nx/src/utils/package-manager';

import executor from './executor';
import { ServeExecutorSchema } from './schema';
import { readEnvFile } from '../../utils/env-file';

jest.mock('child_process', () => ({
  ...jest.requireActual('child_process'),
  execSync: jest.fn(),
}));

jest.mock('@nrwl/devkit', () => ({
  ...jest.requireActual('@nrwl/devkit'),
  getPackageManagerCommand: jest.fn(),
}));

jest.mock('../../utils/env-file', () => ({
  readEnvFile: jest.fn(),
}));

const mockedExecSync = jest.mocked(execSync);
const mockedGetPackageManagerCommand = jest.mocked(getPackageManagerCommand);
const mockedReadEnvFile = jest.mocked(readEnvFile);

describe('Serve Executor', () => {
  const options: ServeExecutorSchema = {
    meshYmlPath: 'apps/my-mesh/config',
    tsConfigPath: 'apps/my-mesh/tsconfig.app.json',
    rootPath: 'apps/my-mesh',
    mainPath: 'apps/my-mesh/src/main.ts',
  };

  const executedCommand = () => mockedExecSync.mock.calls[0][0];
  const envBefore = { ...process.env };

  beforeEach(() => {
    jest.resetAllMocks();
    mockedGetPackageManagerCommand.mockReturnValue({
      run: (script: string, args: string) => `npm run ${script} -- ${args}`,
    } as PackageManagerCommands);
  });

  afterEach(() => {
    process.env = { ...envBefore };
  });

  it('runs ts-node-dev with the project, watch folder and main file', async () => {
    await executor(options);

    expect(executedCommand()).toBe(
      'npm run ts-node-dev -- --project "apps/my-mesh/tsconfig.app.json" --log-error --watch "apps/my-mesh" "apps/my-mesh/src/main.ts"'
    );
    expect(mockedExecSync).toHaveBeenCalledWith(expect.any(String), {
      stdio: [0, 1, 2],
      env: expect.objectContaining({
        NX_GRAPHQL_MESH_CONFIG_DIR: resolve('dist/apps/my-mesh/config'),
      }),
    });
  });

  it('passes the configured build directory only to the child process', async () => {
    await executor({
      ...options,
      mainPath: 'custom entry.ts',
      meshYmlPath: 'my apps/custom config',
    });
    expect(executedCommand()).toContain('"custom entry.ts"');
    expect(mockedExecSync.mock.calls[0][1].env.NX_GRAPHQL_MESH_CONFIG_DIR).toBe(
      resolve('dist/my apps/custom config')
    );
    expect(process.env.NX_GRAPHQL_MESH_CONFIG_DIR).toBe(
      envBefore.NX_GRAPHQL_MESH_CONFIG_DIR
    );
  });

  it('quotes paths so folders with spaces work', async () => {
    await executor({
      ...options,
      tsConfigPath: 'my apps/my-mesh/tsconfig.app.json',
      rootPath: 'my apps/my-mesh',
      mainPath: 'my apps/my-mesh/src/main.ts',
    });

    expect(executedCommand()).toContain(
      '--project "my apps/my-mesh/tsconfig.app.json"'
    );
    expect(executedCommand()).toContain('--watch "my apps/my-mesh"');
    expect(executedCommand()).toContain('"my apps/my-mesh/src/main.ts"');
  });

  it('returns success: true when the server stops normally', async () => {
    await expect(executor(options)).resolves.toEqual({ success: true });
  });

  it('returns success: false when the server fails', async () => {
    mockedExecSync.mockImplementation(() => {
      throw new Error('ts-node-dev failed');
    });

    await expect(executor(options)).resolves.toEqual({ success: false });
  });

  it('does not read an env file when none is given', async () => {
    await executor(options);

    expect(mockedReadEnvFile).not.toHaveBeenCalled();
  });

  it('sets the env file variables before starting the server', async () => {
    mockedReadEnvFile.mockReturnValue({ SERVE_TEST_KEY: 'VALUE' });
    let valueWhenStarted: string | undefined;
    mockedExecSync.mockImplementation(() => {
      valueWhenStarted = process.env.SERVE_TEST_KEY;
      return '';
    });

    await executor({ ...options, envFile: 'apps/my-mesh/.env' });

    expect(mockedReadEnvFile).toHaveBeenCalledWith('apps/my-mesh/.env');
    expect(valueWhenStarted).toBe('VALUE');
  });
});
