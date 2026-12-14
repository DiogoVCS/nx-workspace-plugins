import { ExecutorContext } from '@nrwl/devkit';
import * as path from 'path';
import { MutateExecutorSchema } from './schema';
import { execSync } from 'child_process';
import { ModuleKind, transpileModule, TranspileOptions } from 'typescript';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { loadStrykerConfig, StrykerConfig } from './helper';

process.env.NODE_ENV ??= 'test';

export async function strykerExecutor(
  options: MutateExecutorSchema,
  context: ExecutorContext
): Promise<{ success: boolean }> {
  let strykerCommand = 'npx stryker run';
  let strykerConfig: StrykerConfig = {};

  // Without a config path, let Stryker find its default config file.
  if (options.strykerConfig) {
    const strykerConfigPath = path.resolve(context.root, options.strykerConfig);

    //TODO: change this to use @stryker-mutator/core api
    strykerConfig = await loadStrykerConfig(strykerConfigPath);

    // Quoted so paths with spaces (common on Windows) still work.
    strykerCommand += ` "${strykerConfigPath}"`;
  }

  let needsTranspiling = false;
  let jestConfigJsPath;

  if (strykerConfig?.['jest']?.['configFile']) {
    const configFile = strykerConfig['jest']['configFile'];

    const jestConfigFileJs = configFile.replace(
      '/jest.config.ts',
      '/jest.config.js'
    );
    const jestConfigFileTs = configFile.replace(
      '/jest.config.js',
      '/jest.config.ts'
    );

    jestConfigJsPath = path.resolve(context.root, jestConfigFileJs);
    const jestConfigTsPath = path.resolve(context.root, jestConfigFileTs);

    if (existsSync(jestConfigTsPath)) {
      needsTranspiling = true;

      const jestConfig = readFileSync(jestConfigTsPath).toString();

      let result = tsCompile(jestConfig);
      result = result.replace('exports.default', 'module.exports');
      result = result.replace(
        'Object.defineProperty(exports, "__esModule", { value: true });',
        ''
      );
      result = result.replace('"use strict";', '');

      writeFileSync(jestConfigJsPath, result);
    }
  }

  if (options.incremental) {
    strykerCommand += ` --incremental`;
  }

  if (options.mutate && options.mutate !== '') {
    // Quoted so the shell passes globs to Stryker instead of expanding them.
    strykerCommand += ` --mutate "${options.mutate}"`;
  }

  try {
    execSync(strykerCommand, { stdio: [0, 1, 2] });

    if (needsTranspiling && jestConfigJsPath) {
      rmSync(jestConfigJsPath);
    }
  } catch (error) {
    if (needsTranspiling && jestConfigJsPath && existsSync(jestConfigJsPath)) {
      rmSync(jestConfigJsPath);
    }
    return {
      success: false,
    };
  }

  if (needsTranspiling && jestConfigJsPath && existsSync(jestConfigJsPath)) {
    rmSync(jestConfigJsPath);
  }

  return {
    success: true,
  };
}

function tsCompile(source: string, options: TranspileOptions = null): string {
  // Default options -- you could also perform a merge, or use the project tsconfig.json
  if (null === options) {
    options = { compilerOptions: { module: ModuleKind.CommonJS } };
  }
  return transpileModule(source, options).outputText;
}

export default strykerExecutor;
