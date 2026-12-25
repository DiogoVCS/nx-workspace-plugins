const { rmSync } = require('node:fs');
const { setTimeout: delay } = require('node:timers/promises');

const transient = new Set(['EBUSY', 'ENOTEMPTY', 'EPERM', 'EMFILE', 'ENFILE']);
const retries = 15;

// Node 18's synchronous recursive removal can throw EBUSY on the first
// rmdir before its internal retry loop. Retry the whole operation. It may
// already have removed some children. Total backoff is bounded at 30s.
module.exports = async function cleanup(root, remove = rmSync, wait = delay) {
  for (let attempt = 0; ; attempt++) {
    try {
      remove(root, { recursive: true, force: true });
      return;
    } catch (error) {
      if (!transient.has(error.code)) throw error;
      if (attempt === retries) {
        throw new Error(
          `Cleanup of ${root} failed after ${attempt + 1} attempts: ${
            error.code
          } ${error.message}`,
          { cause: error }
        );
      }
      await wait((attempt + 1) * 250);
    }
  }
};
