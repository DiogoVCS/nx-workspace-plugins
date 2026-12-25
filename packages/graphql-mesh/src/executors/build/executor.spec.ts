import { execSync } from 'child_process';
import { copyFileSync, mkdirSync } from 'fs';
import {
  detectPackageManager,
  getPackageManagerCommand,
  logger,
} from '@nrwl/devkit';
import { PackageManagerCommands } from 'nx/src/utils/package-manager';
import { replaceTscAliasPaths } from 'tsc-alias';
import { graphqlMesh } from '@graphql-mesh/cli';

import executor from './executor';
import { BuildExecutorSchema } from './schema';
import {
  copyFilesRecursiveSync,
  copyNonJavascriptFilesRecursiveSync,
} from './copy-files';
import { readEnvFile } from '../../utils/env-file';

jest.mock('child_process', () => ({
  ...jest.requireActual('child_process'),
  execSync: jest.fn(),
}));

jest.mock('fs', () => ({
  ...jest.requireActual('fs'),
  copyFileSync: jest.fn(),
  mkdirSync: jest.fn(),
}));

jest.mock('@nrwl/devkit', () => ({
  ...jest.requireActual('@nrwl/devkit'),
  detectPackageManager: jest.fn(),
  getPackageManagerCommand: jest.fn(),
}));

jest.mock('tsc-alias', () => ({
  replaceTscAliasPaths: jest.fn(),
}));

jest.mock('node-typescript-compiler', () => ({
  compile: jest.fn(),
}));

jest.mock('@graphql-mesh/cli', () => ({
  DEFAULT_CLI_PARAMS: { commandName: 'mesh' },
  graphqlMesh: jest.fn(),
}));

jest.mock('./copy-files', () => ({
  copyFilesRecursiveSync: jest.fn(),
  copyNonJavascriptFilesRecursiveSync: jest.fn(),
}));

jest.mock('../../utils/env-file', () => ({
  readEnvFile: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const tsc = require('node-typescript-compiler');

const mockedExecSync = jest.mocked(execSync);
const mockedCopyFileSync = jest.mocked(copyFileSync);
const mockedMkdirSync = jest.mocked(mkdirSync);
const mockedDetectPackageManager = jest.mocked(detectPackageManager);
const mockedGetPackageManagerCommand = jest.mocked(getPackageManagerCommand);
const mockedReplaceTscAliasPaths = jest.mocked(replaceTscAliasPaths);
const mockedGraphqlMesh = jest.mocked(graphqlMesh);
const mockedCopyFilesRecursiveSync = jest.mocked(copyFilesRecursiveSync);
const mockedCopyNonJavascriptFilesRecursiveSync = jest.mocked(
  copyNonJavascriptFilesRecursiveSync
);
const mockedReadEnvFile = jest.mocked(readEnvFile);
const mockedTscCompile = jest.mocked(tsc.compile);

describe('Build Executor', () => {
  const options: BuildExecutorSchema = {
    meshYmlPath: 'apps/my-mesh/config',
    outputPath: 'dist/apps/my-mesh',
    rootPath: 'apps/my-mesh',
    tsconfigPath: 'apps/my-mesh/tsconfig.app.json',
    typescriptSupport: true,
    singleMeshFile: false,
  };

  const yamlincArgs =
    'yamlinc --output ./dist/apps/my-mesh/config/.meshrc.yml ./apps/my-mesh/config/.meshrc.yml --strict';

  const envBefore = { ...process.env };

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(logger, 'info').mockImplementation();
    jest.spyOn(logger, 'error').mockImplementation();
    mockedDetectPackageManager.mockReturnValue('npm');
    mockedGetPackageManagerCommand.mockReturnValue({
      exec: 'npx',
    } as PackageManagerCommands);
    mockedGraphqlMesh.mockResolvedValue(undefined);
  });

  afterEach(() => {
    process.env = { ...envBefore };
  });

  describe('split .meshrc.yml files (singleMeshFile: false)', () => {
    it('merges them with yamlinc through npx, using double quotes for Windows', async () => {
      await executor(options);

      expect(mockedExecSync).toHaveBeenCalledWith(
        `npx --package=yamlinc -c "${yamlincArgs}"`,
        { stdio: [0, 1, 2] }
      );
    });

    it.each(['yarn', 'pnpm'] as const)(
      'merges them with "%s dlx yamlinc"',
      async (packageManager) => {
        mockedDetectPackageManager.mockReturnValue(packageManager);

        await executor(options);

        expect(mockedExecSync).toHaveBeenCalledWith(
          `${packageManager} dlx ${yamlincArgs}`,
          { stdio: [0, 1, 2] }
        );
      }
    );

    it('stops with success: false when yamlinc fails', async () => {
      mockedExecSync.mockImplementation(() => {
        throw new Error('yamlinc failed');
      });

      const output = await executor(options);

      expect(output).toEqual({ success: false });
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining('Failed to execute command')
      );
      expect(mockedTscCompile).not.toHaveBeenCalled();
      expect(mockedGraphqlMesh).not.toHaveBeenCalled();
    });

    it('does not copy .meshrc.yml itself', async () => {
      await executor(options);

      expect(mockedCopyFileSync).not.toHaveBeenCalled();
    });
  });

  describe('a single .meshrc.yml file (singleMeshFile: true)', () => {
    it('copies it to dist without running yamlinc', async () => {
      await executor({ ...options, singleMeshFile: true });

      expect(mockedExecSync).not.toHaveBeenCalled();
      expect(mockedMkdirSync).toHaveBeenCalledWith('dist/apps/my-mesh/config', {
        recursive: true,
      });
      expect(mockedCopyFileSync).toHaveBeenCalledWith(
        'apps/my-mesh/config/.meshrc.yml',
        'dist/apps/my-mesh/config/.meshrc.yml'
      );
    });

    it('creates the dist folder even without TypeScript support', async () => {
      await executor({
        ...options,
        singleMeshFile: true,
        typescriptSupport: false,
      });

      const mkdirOrder = mockedMkdirSync.mock.invocationCallOrder[0];
      const copyOrder = mockedCopyFileSync.mock.invocationCallOrder[0];
      expect(mkdirOrder).toBeLessThan(copyOrder);
    });
  });

  describe('typescriptSupport: true', () => {
    it('compiles the app and fixes its path aliases', async () => {
      await executor(options);

      expect(mockedTscCompile).toHaveBeenCalledWith({
        project: './apps/my-mesh/tsconfig.app.json',
      });
      expect(mockedReplaceTscAliasPaths).toHaveBeenCalledWith({
        configFile: 'apps/my-mesh/tsconfig.app.json',
      });
    });

    it('copies the non-JavaScript files to the output folder', async () => {
      await executor(options);

      expect(mockedCopyNonJavascriptFilesRecursiveSync).toHaveBeenCalledWith(
        'apps/my-mesh',
        'dist/apps/my-mesh',
        'apps/my-mesh'
      );
    });

    it('builds mesh from the dist folder', async () => {
      await executor(options);

      expect(mockedGraphqlMesh).toHaveBeenCalledWith(expect.any(Object), [
        'build',
        '--dir',
        'dist/apps/my-mesh/config',
      ]);
    });
  });

  describe('typescriptSupport: false', () => {
    it('skips compiling and builds mesh from the source folder', async () => {
      await executor({ ...options, typescriptSupport: false });

      expect(mockedTscCompile).not.toHaveBeenCalled();
      expect(mockedCopyNonJavascriptFilesRecursiveSync).not.toHaveBeenCalled();
      expect(mockedGraphqlMesh).toHaveBeenCalledWith(expect.any(Object), [
        'build',
        '--dir',
        'apps/my-mesh/config',
      ]);
    });
  });

  it('passes the file type to mesh build', async () => {
    await executor({ ...options, fileType: 'json' });

    expect(mockedGraphqlMesh).toHaveBeenCalledWith(expect.any(Object), [
      'build',
      '--dir',
      'dist/apps/my-mesh/config',
      '--fileType',
      'json',
    ]);
  });

  it('sets the env file variables before mesh build runs', async () => {
    mockedReadEnvFile.mockReturnValue({ BUILD_TEST_KEY: 'VALUE' });
    let valueDuringBuild: string | undefined;
    mockedGraphqlMesh.mockImplementation(async () => {
      valueDuringBuild = process.env.BUILD_TEST_KEY;
      return undefined as never;
    });

    await executor({ ...options, envFile: 'apps/my-mesh/.env' });

    expect(mockedReadEnvFile).toHaveBeenCalledWith('apps/my-mesh/.env');
    expect(valueDuringBuild).toBe('VALUE');
  });

  it('copies the build output to .compiled for the app tests', async () => {
    const output = await executor(options);

    expect(output).toEqual({ success: true });
    expect(mockedCopyFilesRecursiveSync).toHaveBeenCalledWith(
      'dist/apps/my-mesh/config',
      'apps/my-mesh/.compiled'
    );
  });

  it('returns success: false when mesh build fails', async () => {
    mockedGraphqlMesh.mockRejectedValue(new Error('mesh build failed'));

    const output = await executor(options);

    expect(output).toEqual({ success: false });
    expect(mockedCopyFilesRecursiveSync).not.toHaveBeenCalled();
  });
});
