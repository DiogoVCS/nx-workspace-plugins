import { StartExecutorSchema } from './schema';
import { execSync } from 'child_process';
import { readEnvFile } from '../../utils/env-file';

export function startEnvironment(
  inherited: NodeJS.ProcessEnv,
  overrides: Record<string, string>,
  platform: NodeJS.Platform
): NodeJS.ProcessEnv {
  if (platform !== 'win32') return { ...inherited, ...overrides };

  // Windows lookups ignore case, but spreading process.env loses that behavior.
  // Node passes only the first sorted alias to a Windows child process.
  const env: NodeJS.ProcessEnv = Object.create(null);
  const names = new Map<string, string>();
  for (const source of [inherited, overrides]) {
    for (const [key, value] of Object.entries(source)) {
      const normalized = key.toUpperCase();
      const name = names.get(normalized) ?? key;
      names.set(normalized, name);
      env[name] = value;
    }
  }
  return env;
}

export default async function runExecutor(options: StartExecutorSchema) {
  const meshDir = options.typescriptSupport
    ? `dist/${options.meshYmlPath}`
    : options.meshYmlPath;
  const startCommand = `mesh start --dir "${meshDir}"`;

  // Passed through `env` instead of as `KEY=VALUE mesh start`,
  // which only works in POSIX shells and not on Windows.
  const env = options.envFile
    ? startEnvironment(
        process.env,
        readEnvFile(options.envFile),
        process.platform
      )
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
