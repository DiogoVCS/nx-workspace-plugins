import * as dotenv from 'dotenv';
import { readFileSync } from 'fs';
import * as path from 'path';
import { logger } from '@nrwl/devkit';

/**
 * Reads a .env file and returns its variables, without changing process.env.
 *
 * The path is relative to the folder Nx runs in (the workspace root).
 * Returns an empty object, after a warning, when the file can't be read.
 */
export function readEnvFile(envFile: string): Record<string, string> {
  try {
    return dotenv.parse(readFileSync(path.resolve(process.cwd(), envFile)));
  } catch (error) {
    logger.warn(`Error reading .env file: ${error}`);
    return {};
  }
}
