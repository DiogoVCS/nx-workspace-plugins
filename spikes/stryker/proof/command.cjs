// Supervise only this command's process tree. No shell interpolation.
const { spawn, execFileSync } = require('node:child_process');
const windows = process.platform === 'win32';
const [limit, ...args] = process.argv.slice(2);
const child = spawn(process.execPath, args, {
  stdio: 'inherit',
  detached: !windows,
});
let stopping = false;
function stop() {
  if (stopping || !child.pid) return;
  stopping = true;
  console.error('Stopping proof command tree', child.pid);
  if (windows)
    execFileSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
      timeout: 15000,
      stdio: 'inherit',
    });
  else process.kill(-child.pid, 'SIGKILL');
}
const timer = setTimeout(stop, Number(limit));
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
child.once('exit', (code) => {
  clearTimeout(timer);
  process.exitCode = stopping ? 124 : code ?? 1;
});
