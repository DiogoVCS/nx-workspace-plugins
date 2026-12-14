import { ServeExecutorSchema } from './schema';
import { execSync } from 'child_process';
import { getPackageManagerCommand } from '@nrwl/devkit';
import { readEnvFile } from '../../utils/env-file';

export default async function runExecutor(options: ServeExecutorSchema) {
  const packageManager = getPackageManagerCommand();

  if (options.envFile) {
    Object.assign(process.env, readEnvFile(options.envFile));
  }

  //FIXME:
  // if (options.port) {
  //   serveCommand += ` --port ${options.port}`
  // }

  const serveCommand = packageManager.run(
    'ts-node-dev',
    `--project "${options.tsConfigPath}" --log-error --watch "${options.rootPath}" "${options.mainPath}"`
  );

  try {
    execSync(serveCommand, { stdio: [0, 1, 2] });
  } catch (e) {
    return {
      success: false,
    };
  }

  return {
    success: true,
  };
}
