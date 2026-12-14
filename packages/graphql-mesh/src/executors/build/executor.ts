import { BuildExecutorSchema } from './schema';
import { execSync } from 'child_process';
import { copyFileSync, mkdirSync } from 'fs';
import {
  detectPackageManager,
  getPackageManagerCommand,
  logger,
} from '@nrwl/devkit';
import { replaceTscAliasPaths } from 'tsc-alias';
import { PackageManagerCommands } from 'nx/src/utils/package-manager';
import { DEFAULT_CLI_PARAMS, graphqlMesh } from '@graphql-mesh/cli';
import { readEnvFile } from '../../utils/env-file';
import {
  copyFilesRecursiveSync,
  copyNonJavascriptFilesRecursiveSync,
} from './copy-files';

// eslint-disable-next-line
const tsc = require('node-typescript-compiler');

export default async function runExecutor(options: BuildExecutorSchema) {
  const packageManager = getPackageManagerCommand();

  if (!options.singleMeshFile) {
    const merged = constructMeshRcYamlFile(options.meshYmlPath, packageManager);
    if (!merged) {
      return { success: false };
    }
  }

  if (options.typescriptSupport) {
    await transpileTypescriptFiles(options);
    copyNonJavascriptFilesRecursiveSync(
      options.rootPath,
      options.outputPath,
      options.rootPath
    );
  }

  if (options.singleMeshFile) {
    const meshRcOutputDir = `dist/${options.meshYmlPath}`;
    mkdirSync(meshRcOutputDir, { recursive: true });
    copyFileSync(
      `${options.meshYmlPath}/.meshrc.yml`,
      `${meshRcOutputDir}/.meshrc.yml`
    );
  }

  return runBuildCommand(options);
}

async function runBuildCommand(options: BuildExecutorSchema) {
  try {
    if (options.envFile) {
      Object.assign(process.env, readEnvFile(options.envFile));
    }

    const buildArgs = ['build'];
    if (options.typescriptSupport) {
      buildArgs.push('--dir', `dist/${options.meshYmlPath}`);
    } else {
      buildArgs.push('--dir', `${options.meshYmlPath}`);
    }

    if (options.fileType) {
      buildArgs.push('--fileType', `${options.fileType}`);
    }

    await graphqlMesh({ ...DEFAULT_CLI_PARAMS }, buildArgs);
  } catch (e) {
    return {
      success: false,
    };
  }

  // copy files in order to use in unit tests.
  copyFilesRecursiveSync(
    `dist/${options.meshYmlPath}`,
    `${options.rootPath}/.compiled`
  );

  return {
    success: true,
  };
}

/** Merges the split .meshrc.yml files into one. Returns false if it fails. */
function constructMeshRcYamlFile(
  meshYmlPath: string,
  packageManagerCommands: PackageManagerCommands
): boolean {
  const packageManager = detectPackageManager();
  const baseCommand = `yamlinc --output ./dist/${meshYmlPath}/.meshrc.yml ./${meshYmlPath}/.meshrc.yml --strict`;
  let yamLincCommand = '';

  if (packageManager === 'npm') {
    // Double quotes: Windows cmd doesn't treat single quotes as quotes.
    yamLincCommand = `${packageManagerCommands.exec} --package=yamlinc -c "${baseCommand}"`;
  } else {
    yamLincCommand = `${packageManager} dlx ${baseCommand}`;
  }

  try {
    logger.info(` > ${yamLincCommand}`);
    execSync(yamLincCommand, { stdio: [0, 1, 2] });
    return true;
  } catch (e) {
    logger.error(`Failed to execute command: ${yamLincCommand}`);
    return false;
  }
}

async function transpileTypescriptFiles(options: BuildExecutorSchema) {
  await tsc.compile({ project: `./${options.tsconfigPath}` });
  await replaceTscAliasPaths({ configFile: options.tsconfigPath });
}
