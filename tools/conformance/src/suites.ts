import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  COMPLETE_MARKER,
  download,
  invokeAll,
  prepareOnce,
  readJson,
  readTar,
  sha256,
  writeBelow,
} from '@exemplarjs/test-common';
import { DATA, PACKAGE } from './paths.ts';

/** A suite published as one archive. */
interface ArchiveSuite {
  readonly kind: 'archive';
  readonly url: string;
  readonly sha256: string;
  /** Fetched only by the tool that needs it, not before every conformance run. */
  readonly onDemand?: boolean;
}

/** A suite published as separate files under one base URL. */
interface FilesSuite {
  readonly kind: 'files';
  readonly base: string;
  readonly files: Readonly<Record<string, string>>;
}

/** How a suite is fetched and checked, as `suites.json` pins it. */
export type SuiteSpec = ArchiveSuite | FilesSuite;

/** How many files of a files suite are fetched at once. */
const PARALLEL_DOWNLOADS = 4;

/** Reads the pinned suites. */
export function readSuites(): Record<string, SuiteSpec> {
  return readJson(PACKAGE, 'suites.json');
}

/** A suite's spec, as `suites.json` pins it. */
function specOf(name: string): SuiteSpec {
  const spec = readSuites()[name];
  if (!spec) throw new Error(`No suite named ${name} in suites.json`);
  return spec;
}

/** Downloads a file and checks it against its pinned hash. */
async function downloadPinned(url: string, expected: string): Promise<Uint8Array> {
  const data = await download(url);
  const actual = sha256(data);
  if (actual !== expected) throw new Error(`${url} has SHA-256 ${actual}, not the pinned ${expected}`);
  return data;
}

/** Fetches a files suite's files a few at a time; files already there and matching their hashes are kept, so an interrupted fetch resumes. */
async function fetchFiles(spec: FilesSuite, directory: string): Promise<void> {
  const tasks = Object.entries(spec.files).map(([file, expected]) => async () => {
    const existing = path.join(directory, file);
    if (existsSync(existing) && sha256(readFileSync(existing)) === expected) return;
    writeBelow(directory, file, await downloadPinned(new URL(file, spec.base).href, expected));
  });
  await invokeAll(tasks, PARALLEL_DOWNLOADS);
  writeFileSync(path.join(directory, COMPLETE_MARKER), '');
}

/** Fetches and unpacks an archive suite. */
function fetchArchive(spec: ArchiveSuite, directory: string): Promise<void> {
  return prepareOnce(directory, async (folder) => {
    const archive = await downloadPinned(spec.url, spec.sha256);
    for (const entry of readTar(archive)) writeBelow(folder, entry.path, entry.data);
  });
}

/** Returns the folder that holds a suite's catalog, fetching the suite first if it is missing. */
export async function suiteRoot(name: string): Promise<string> {
  const spec = specOf(name);
  const directory = path.join(DATA, name);
  if (!existsSync(path.join(directory, COMPLETE_MARKER)))
    await (spec.kind === 'archive' ? fetchArchive(spec, directory) : fetchFiles(spec, directory));
  if (spec.kind === 'files') return directory;
  // Each archive holds one folder, with the catalog in it.
  const folder = readdirSync(directory).find((each) => !each.startsWith('.'));
  if (folder === undefined) throw new Error(`No folder in ${directory}`);
  return path.join(directory, folder);
}

/** Downloads a suite's files and returns their SHA-256 hashes, for pinning in `suites.json`. */
export async function pin(name: string): Promise<Record<string, string>> {
  const spec = specOf(name);
  const [files, base] = spec.kind === 'archive' ? [[spec.url]] : [Object.keys(spec.files), spec.base];
  const hashes: Record<string, string> = {};
  // eslint-disable-next-line no-await-in-loop -- one download at a time, sparing the servers
  for (const file of files) hashes[file] = sha256(await download(new URL(file, base).href));
  return hashes;
}
