const assert = require('node:assert/strict');
require('../../workspace.cjs')('graphql-mesh', async (ctx) => {
  const { write, read, nx, fail, file, t } = ctx;
  const generator = '@diogovcs/graphql-mesh:install';
  for (const flags of [
    [],
    ['--singleMeshFile', '--directory=team', '--tags=api,local'],
  ]) {
    const output = nx(
      'generate',
      generator,
      'gateway',
      '--dry-run',
      '--interactive=false',
      ...flags
    );
    const folder = flags.length ? 'apps/team/gateway' : 'apps/gateway';
    assert.ok(
      output.replaceAll('\\', '/').includes(folder + '/config/.meshrc.yml'),
      output
    );
  }
  const dir = 'apps/team/api';
  const meshYmlPath = dir + '/config';
  const options = {
    meshYmlPath,
    rootPath: dir,
    outputPath: 'dist/' + dir,
    tsconfigPath: dir + '/tsconfig.json',
    singleMeshFile: true,
    fileType: 'ts',
    envFile: file('source.env'),
  };
  const target = (name, opts) => ({
    executor: '@diogovcs/graphql-mesh:' + name,
    options: opts,
  });
  write(dir + '/project.json', {
    name: 'api',
    root: dir,
    targets: {
      build: target('build', options),
      start: target('start', { meshYmlPath, typescriptSupport: true }),
    },
  });
  write(options.tsconfigPath, {
    compilerOptions: { outDir: '../../../dist/' + dir, skipLibCheck: true },
    include: ['src/*.ts'],
  });
  write(dir + '/src/main.ts', 'export const marker: number = 42');
  write(dir + '/src/data.json', {
    title: 'Greeting',
    type: 'object',
    properties: { message: { type: 'string' } },
  });
  const yaml = meshYmlPath + '/.meshrc.yml';
  const source = require('node:http')
    .createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ message: req.url }));
    })
    .listen(0, '127.0.0.1');
  t.after(() => {
    source.close();
    source.closeAllConnections();
  });
  await require('node:events').once(source, 'listening');
  write('source.env', 'LOCAL_API=http://127.0.0.1:' + source.address().port);
  write(yaml, {
    sources: [
      {
        name: 'Local',
        handler: {
          jsonSchema: {
            endpoint: '${LOCAL_API}',
            operations: [
              {
                type: 'Query',
                field: 'hello',
                path: '/hello',
                method: 'GET',
                responseSchema: '../src/data.json',
              },
            ],
          },
        },
      },
    ],
  });
  nx('build', 'api');
  assert.match(read('dist/' + meshYmlPath + '/.mesh/schema.graphql'), /hello/);
  assert.match(read(dir + '/.compiled/.mesh/index.ts'), /getBuiltMesh/);
  await require('./server.cjs')(ctx);
  write(yaml, 'sources: [');
  fail(/YAML|unexpected end|flow collection/i, 'build', 'api');
});
