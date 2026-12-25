import { ExecutorContext } from '@nrwl/devkit';
import * as path from 'path';
import { MutateExecutorSchema } from './schema';
import { execSync } from 'child_process';
import { ModuleKind, transpileModule, TranspileOptions } from 'typescript';
import {
  existsSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { loadStrykerConfig, StrykerConfig } from './helper';

process.env.NODE_ENV ??= 'test';

export async function strykerExecutor(
  options: MutateExecutorSchema,
  context: ExecutorContext
): Promise<{ success: boolean }> {
  // Jest can expand Windows short names. Stryker compares coverage paths by string.
  const root = realpathSync.native(context.root);
  let strykerCommand = 'npx stryker run';
  let strykerConfig: StrykerConfig = {};

  // Without a config path, let Stryker find its default config file.
  if (options.strykerConfig) {
    const strykerConfigPath = path.resolve(root, options.strykerConfig);

    //TODO: change this to use @stryker-mutator/core api
    strykerConfig = await loadStrykerConfig(strykerConfigPath);

    // Quoted so paths with spaces (common on Windows) still work.
    strykerCommand += ` "${strykerConfigPath}"`;
  }

  if (options.incremental) {
    strykerCommand += ` --incremental`;
  }

  if (options.mutate && options.mutate !== '') {
    // Quoted so the shell passes globs to Stryker instead of expanding them.
    strykerCommand += ` --mutate "${options.mutate}"`;
  }

  const generatedConfig = generateJestConfig(
    root,
    strykerConfig?.jest?.configFile
  );

  try {
    execSync(strykerCommand, { cwd: root, stdio: [0, 1, 2] });
    return { success: true };
  } catch (error) {
    return { success: false };
  } finally {
    if (generatedConfig) {
      rmSync(generatedConfig, { force: true });
    }
  }
}

function generateJestConfig(
  root: string,
  configFile?: string
): string | undefined {
  if (!configFile) return;

  const configPath = path.resolve(root, configFile);
  if (!/^jest\.config\.[jt]s$/.test(path.basename(configPath))) return;

  const directory = path.dirname(configPath);
  const jsPath = path.join(directory, 'jest.config.js');
  const tsPath = path.join(directory, 'jest.config.ts');
  if (existsSync(jsPath) || !existsSync(tsPath)) return;

  const result = tsCompile(readFileSync(tsPath).toString())
    .replace('exports.default', 'module.exports')
    .replace(
      'Object.defineProperty(exports, "__esModule", { value: true });',
      ''
    )
    .replace('"use strict";', '');

  writeFileSync(jsPath, result, { flag: 'wx' });
  return jsPath;
}

function tsCompile(source: string, options: TranspileOptions = null): string {
  // Default options -- you could also perform a merge, or use the project tsconfig.json
  if (null === options) {
    options = { compilerOptions: { module: ModuleKind.CommonJS } };
  }
  return transpileModule(source, options).outputText;
}

export default strykerExecutor;
