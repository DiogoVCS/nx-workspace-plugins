const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
function hash(text) {
  return createHash('sha256').update(text).digest('hex');
}
function verify(file) {
  const content = fs.readFileSync(file, 'utf8');
  const split = content.indexOf('\n');
  if (
    content.slice(0, split) !==
    '# generated ' + hash(content.slice(split + 1))
  )
    throw Error('Refusing unowned or modified output: ' + file);
}
module.exports = async ({ action }, ctx) => {
  const cwd = path.resolve(
    ctx.root,
    ctx.projectsConfigurations.projects[ctx.projectName].root
  );
  const local = createRequire(path.join(cwd, 'package.json'));
  const serve = action === 'serve';
  const manifest = local.resolve(
    (serve ? '@graphql-hive/gateway' : '@graphql-mesh/compose-cli') +
      '/package.json'
  );
  const bin = path.join(
    path.dirname(manifest),
    local(manifest).bin[serve ? 'hive-gateway' : 'mesh-compose']
  );
  const dir = path.join(cwd, 'generated');
  const file = path.join(
    dir,
    action === 'emit' ? 'books.graphql' : 'supergraph.graphql'
  );
  if (serve || fs.existsSync(file)) verify(file);
  if (!serve && !fs.existsSync(path.join(cwd, 'mesh.config.ts')))
    throw Error('Missing mesh.config.ts');
  if (serve && !process.env.GATEWAY_PORT) throw Error('Set GATEWAY_PORT');
  fs.mkdirSync(dir, { recursive: true });
  const temp = serve ? null : fs.mkdtempSync(path.join(dir, 'stage-'));
  try {
    const output = serve ? null : path.join(temp, 'schema.graphql');
    const args = serve
      ? [
          'supergraph',
          file,
          '--host',
          '127.0.0.1',
          '--port',
          process.env.GATEWAY_PORT,
        ]
      : [
          '-c',
          'mesh.config.ts',
          ...(action === 'emit' ? ['--subgraph', 'Books'] : []),
          '-o',
          output,
        ];
    const child = spawn(process.execPath, [bin, ...args], {
      cwd,
      stdio: 'inherit',
    });
    const stop = () => child.kill('SIGTERM');
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
    if (serve) console.log('Gateway pid', child.pid);
    let code;
    try {
      [code] = await once(child, 'close');
    } finally {
      process.off('SIGTERM', stop);
      process.off('SIGINT', stop);
    }
    if (code !== 0) return { success: false };
    if (!serve) {
      const text = fs.readFileSync(output, 'utf8');
      if (!text.trim()) throw Error('Empty SDL');
      fs.writeFileSync(output, '# generated ' + hash(text) + '\n' + text);
      if (fs.existsSync(file)) verify(file);
      fs.renameSync(output, file);
    }
    return { success: true };
  } finally {
    if (temp) fs.rmSync(temp, { recursive: true, maxRetries: 5 });
  }
};
