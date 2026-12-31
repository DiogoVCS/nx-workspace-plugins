// Windows process.kill forcibly terminates Node. Exercise the real Hive
// signal handlers via a consumer-local stop file instead. Only Hive polls.
if (process.argv[1] === process.env.MESH_PROOF_BIN) {
  const fs = require('node:fs');
  const timer = setInterval(() => {
    if (!fs.existsSync(process.env.MESH_PROOF_STOP)) return;
    clearInterval(timer);
    process.emit('SIGTERM');
  }, 100);
  timer.unref();
}
