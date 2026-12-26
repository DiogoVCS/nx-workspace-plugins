const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { dirname, join } = require('node:path');
const { realpathSync } = require('node:fs');
module.exports = async (options, context) => {
  const cwd = realpathSync.native(context.root);
  const local = createRequire(join(cwd, 'package.json'));
  const pkg = local.resolve('@stryker-mutator/core/package.json');
  const args = [join(dirname(pkg), local(pkg).bin.stryker), 'run'];
  if (options.strykerConfig) args.push(options.strykerConfig);
  if (options.incremental) args.push('--incremental');
  if (options.mutate) args.push('--mutate', options.mutate);
  const result = spawnSync(process.execPath, args, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  return { success: result.status === 0 };
};
