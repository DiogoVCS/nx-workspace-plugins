import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'fs';
import * as path from 'path';

/** Copies a file, or a folder and everything in it. */
export function copyFilesRecursiveSync(src: string, dest: string) {
  const exists: boolean = existsSync(src);
  const stats = exists && statSync(src);
  const isDirectory = exists && stats.isDirectory();
  if (isDirectory) {
    mkdirSync(dest, { recursive: true });
    readdirSync(src).forEach((childItemName: string) => {
      copyFilesRecursiveSync(
        path.join(src, childItemName),
        path.join(dest, childItemName)
      );
    });
  } else {
    copyFileSync(src, dest);
  }
}

const JAVASCRIPT_OR_MESH_RC_FILE = /(\.ts|\.js|\.meshrc\.yml)$/;

/**
 * Copies the files that tsc doesn't emit (JSON, GraphQL, YAML...) to the
 * output folder. Skips .ts/.js files, .meshrc.yml and the files directly
 * in the project root (tsconfig, jest config...).
 */
export function copyNonJavascriptFilesRecursiveSync(
  src: string,
  dest: string,
  rootDir: string
) {
  const exists: boolean = existsSync(src);
  const stats = exists && statSync(src);
  const isDirectory = exists && stats.isDirectory();
  if (isDirectory) {
    mkdirSync(dest, { recursive: true });
    readdirSync(src).forEach((childItemName: string) => {
      copyNonJavascriptFilesRecursiveSync(
        path.join(src, childItemName),
        path.join(dest, childItemName),
        rootDir
      );
    });
  } else {
    const isJavascriptOrMeshRcFile = JAVASCRIPT_OR_MESH_RC_FILE.test(src);
    // path.resolve so this works with Windows backslashes and trailing slashes.
    const fileOnRootFolder =
      path.resolve(path.dirname(src)) === path.resolve(rootDir);

    if (!isJavascriptOrMeshRcFile && !fileOnRootFolder) {
      copyFileSync(src, dest);
    }
  }
}
