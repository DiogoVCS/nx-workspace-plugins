import { StartExecutorSchema } from './schema';
import { execSync } from 'child_process';
import { readEnvFile } from '../../utils/env-file';

export default async function runExecutor(options: StartExecutorSchema) {
  const meshDir = options.typescriptSupport
    ? `dist/${options.meshYmlPath}`
    : options.meshYmlPath;
  const startCommand = `mesh start --dir "${meshDir}"`;

  // Passed through `env` instead of as `KEY=VALUE mesh start`,
  // which only works in POSIX shells and not on Windows.
  const env = options.envFile
    ? { ...process.env, ...readEnvFile(options.envFile) }
    : process.env;

  try {
    execSync(startCommand, { stdio: [0, 1, 2], env });
  } catch (e) {
    return {
      success: false,
    };
  }

  return {
    success: true,
  };
}
