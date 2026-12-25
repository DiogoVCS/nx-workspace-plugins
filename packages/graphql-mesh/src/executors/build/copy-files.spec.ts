import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import * as path from 'path';

import {
  copyFilesRecursiveSync,
  copyNonJavascriptFilesRecursiveSync,
} from './copy-files';

// These tests use real files, so they also check path handling on Windows.
describe('copy files', () => {
  let tempDir: string;

  const write = (relativePath: string, content = relativePath) => {
    const file = path.join(tempDir, relativePath);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  };
  const exists = (relativePath: string) =>
    existsSync(path.join(tempDir, relativePath));
  const read = (relativePath: string) =>
    readFileSync(path.join(tempDir, relativePath), 'utf-8');

  beforeEach(() => {
    tempDir = mkdtempSync(path.join(tmpdir(), 'copy-files-'));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('copyFilesRecursiveSync', () => {
    it('copies a folder and everything in it', () => {
      write('src/a.txt');
      write('src/nested/deeper/b.js');

      copyFilesRecursiveSync(
        path.join(tempDir, 'src'),
        path.join(tempDir, 'out')
      );

      expect(read('out/a.txt')).toBe('src/a.txt');
      expect(read('out/nested/deeper/b.js')).toBe('src/nested/deeper/b.js');
    });

    it('creates missing parent folders of the destination', () => {
      write('src/a.txt');

      copyFilesRecursiveSync(
        path.join(tempDir, 'src'),
        path.join(tempDir, 'missing/parent/out')
      );

      expect(exists('missing/parent/out/a.txt')).toBe(true);
    });

    it('copies a single file', () => {
      write('a.txt');

      copyFilesRecursiveSync(
        path.join(tempDir, 'a.txt'),
        path.join(tempDir, 'b.txt')
      );

      expect(read('b.txt')).toBe('a.txt');
    });
  });

  describe('copyNonJavascriptFilesRecursiveSync', () => {
    const copyApp = (root = path.join(tempDir, 'app')) =>
      copyNonJavascriptFilesRecursiveSync(
        root,
        path.join(tempDir, 'dist'),
        root
      );

    it('copies non-JavaScript files from sub folders', () => {
      write('app/src/json-schemas/user.json');
      write('app/src/example-query.graphql');
      write('app/config/apis/api.yml');

      copyApp();

      expect(exists('dist/src/json-schemas/user.json')).toBe(true);
      expect(exists('dist/src/example-query.graphql')).toBe(true);
      expect(exists('dist/config/apis/api.yml')).toBe(true);
    });

    it('skips .ts, .js and .meshrc.yml files', () => {
      write('app/src/main.ts');
      write('app/src/main.js');
      write('app/config/.meshrc.yml');

      copyApp();

      expect(exists('dist/src/main.ts')).toBe(false);
      expect(exists('dist/src/main.js')).toBe(false);
      expect(exists('dist/config/.meshrc.yml')).toBe(false);
    });

    it('copies files whose names only end in "ts" or "js" without a dot', () => {
      write('app/src/hosts');
      write('app/src/fonts');

      copyApp();

      expect(exists('dist/src/hosts')).toBe(true);
      expect(exists('dist/src/fonts')).toBe(true);
    });

    it('skips files directly in the project root', () => {
      write('app/tsconfig.app.json');
      write('app/project.json');
      write('app/src/data.json');

      copyApp();

      expect(exists('dist/tsconfig.app.json')).toBe(false);
      expect(exists('dist/project.json')).toBe(false);
      expect(exists('dist/src/data.json')).toBe(true);
    });

    it('skips root files when the root path has a trailing separator', () => {
      write('app/project.json');

      copyApp(path.join(tempDir, 'app') + path.sep);

      expect(exists('dist/project.json')).toBe(false);
    });
  });
});
