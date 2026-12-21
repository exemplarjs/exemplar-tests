import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** Every file below a directory, by its path relative to the directory. */
export function filesBelow(directory: string): string[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(directory, path.join(entry.parentPath, entry.name)));
}

/** Writes a file below a directory, creating its folders, and refuses a path that leads outside it. */
export function writeBelow(directory: string, relative: string, data: Uint8Array | string): void {
  const target = path.resolve(directory, relative);
  if (!target.startsWith(directory + path.sep)) throw new Error(`Refusing to write ${relative} outside ${directory}`);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, data);
}

/** Reads a JSON file, named by its path segments. */
export function readJson<T>(...segments: readonly string[]): T {
  return JSON.parse(readFileSync(path.join(...segments), 'utf8')) as T;
}

/** The spaces each level of a JSON file is indented by. */
const JSON_INDENT = 2;

/** Writes a value as an indented JSON file, creating its folder. */
export function writeJson(file: string, value: unknown, indent = JSON_INDENT): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, undefined, indent)}\n`);
}

/** A file as a parser is given it: its bytes and its file URL. */
export function sourceOf(file: string): { readonly bytes: Uint8Array; readonly systemId: string } {
  return { bytes: readFileSync(file), systemId: pathToFileURL(file).href };
}

/** The empty file that marks a folder whose every file has been fetched and checked. */
export const COMPLETE_MARKER = '.complete';

/** Prepares a folder once, or anew when `force`: its files are written beside it, then moved into place, so no reader sees it half written. */
export async function prepareOnce(
  directory: string,
  prepare: (stagingDirectory: string) => Promise<void>,
  force = false
): Promise<void> {
  const isComplete = (): boolean => !force && existsSync(path.join(directory, COMPLETE_MARKER));
  if (isComplete()) return;
  const stagingDirectory = `${directory}.preparing-${process.pid}`;
  rmSync(stagingDirectory, { recursive: true, force: true });
  mkdirSync(stagingDirectory, { recursive: true });
  await prepare(stagingDirectory);
  writeFileSync(path.join(stagingDirectory, COMPLETE_MARKER), '');
  if (isComplete()) {
    // Another process finished first; its copy is the same.
    rmSync(stagingDirectory, { recursive: true, force: true });
    return;
  }
  rmSync(directory, { recursive: true, force: true });
  renameSync(stagingDirectory, directory);
}
