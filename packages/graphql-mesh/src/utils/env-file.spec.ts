import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import * as path from 'path';
import { logger } from '@nrwl/devkit';

import { readEnvFile } from './env-file';

describe('readEnvFile', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(path.join(tmpdir(), 'env-file-'));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('returns the variables in the file', () => {
    const envFile = path.join(tempDir, '.env');
    writeFileSync(envFile, 'KEY=VALUE\nOTHER_KEY=other value\n');

    expect(readEnvFile(envFile)).toEqual({
      KEY: 'VALUE',
      OTHER_KEY: 'other value',
    });
  });

  it('reads a relative path from the folder Nx runs in', () => {
    writeFileSync(path.join(tempDir, '.env'), 'KEY=VALUE\n');
    jest.spyOn(process, 'cwd').mockReturnValue(tempDir);

    expect(readEnvFile('.env')).toEqual({ KEY: 'VALUE' });
  });

  it('does not change process.env', () => {
    const envFile = path.join(tempDir, '.env');
    writeFileSync(envFile, 'READ_ENV_FILE_TEST_KEY=VALUE\n');

    readEnvFile(envFile);

    expect(process.env.READ_ENV_FILE_TEST_KEY).toBeUndefined();
  });

  it('warns and returns no variables when the file is missing', () => {
    const warnSpy = jest.spyOn(logger, 'warn').mockImplementation();

    expect(readEnvFile(path.join(tempDir, 'missing.env'))).toEqual({});
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Error reading .env file')
    );
  });
});
