import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempDisposableSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  type Configuration,
  type Input,
  type Workload,
  XMLLINT,
  type XmlParser,
  createXercesAdapter,
  exemplarAdapter,
} from '@exemplarjs/adapters';
import {
  BYTES_PER_GIB,
  COMPLETE_MARKER,
  Harness,
  download,
  filesBelow,
  prepareOnce,
  readJson,
  readTar,
  readZip,
  sha256,
  sum,
  writeBelow,
  writeJson,
} from '@exemplarjs/test-common';
import { byCodeUnit } from '@exemplarjs/xml/internal';
import { canonicalOutput, differenceDetail } from './canonical-output.ts';
import { DATA, PACKAGE, STYLESHEETS } from './paths.ts';
import { SCALING_SERIES, generateSyntheticDocument } from './synthetic.ts';

/** Files taken from a `.tar.gz`, a `.tar.bz2` or a `.zip`, with its top folder removed. */
interface ArchiveSource {
  readonly kind: 'archive';
  readonly url: string;
  readonly include: string;
  readonly exclude?: string;
}

/** Files fetched one by one, into `target` below the dataset when it is given. */
interface FilesSource {
  readonly kind: 'files';
  readonly base: string;
  readonly files: readonly string[];
  readonly target?: string;
}

/** A small file whose text the spec gives; with `copies`, that many files numbered before the extension. */
interface GeneratedSource {
  readonly kind: 'generated';
  readonly path: string;
  readonly text: string;
  readonly copies?: number;
}

/** XMark documents built by compiling CWI's generator. */
interface XmarkSource {
  readonly kind: 'xmark';
  readonly url: string;
  readonly factors: readonly number[];
}

/** A copy of another dataset with one transformation applied; `copy` takes only the files `include` selects. */
interface DerivedSource {
  readonly kind: 'derived';
  readonly dataset: string;
  readonly transform: 'crlf' | 'expanded' | 'simplified' | 'copy';
  readonly include?: string;
}

/** The topics DITA-OT preprocesses from a map of another dataset, filtered by a DITAVAL file, as its HTML5 step reads them. */
interface DitaSource {
  readonly kind: 'dita';
  readonly dataset: string;
  readonly map: string;
  readonly filter?: string;
  /** The DITA-OT release zip that runs the preprocessing. */
  readonly toolkit: string;
}

/** A document of a number of elements, generated from a fixed seed. */
interface SyntheticSource {
  readonly kind: 'synthetic';
  readonly elements: number;
}

type Source =
  | ArchiveSource
  | FilesSource
  | GeneratedSource
  | XmarkSource
  | DerivedSource
  | DitaSource
  | SyntheticSource;

/** The kinds of source whose files are fetched, and so pinned by a manifest; what a tool writes is not. */
const PINNED: ReadonlySet<Source['kind']> = new Set(['archive', 'files', 'generated', 'xmark']);

/** A stylesheet that is a file of another dataset, which fetches it with the modules it imports. */
interface FetchedStylesheet {
  readonly dataset: string;
  readonly path: string;
  /** The OASIS catalog in that dataset which the stylesheet's modules and the documents it loads are resolved through. */
  readonly catalog?: string;
}

/** A dataset as `datasets.json` describes it, or the synthetic series. */
export interface DatasetSpec {
  /** What the report calls the dataset, what it stands for in a sentence, and what it explains about it, a point per entry. */
  readonly title: string;
  readonly summary?: string;
  readonly about?: readonly string[];
  readonly version: string;
  readonly license: string;
  /** Selects, by relative path, the files the workloads read; a dataset without it only supplies files to others. */
  readonly documentPattern?: string;
  /** How its documents are read: `external` reads the DTDs and entities they refer to, below the dataset's folder. */
  readonly configuration?: Configuration;
  /** The workloads run on it; all but `dtd`, `compile`, `axes` and the XSLT workloads by default. */
  readonly workloads?: readonly Workload[];
  /** The stylesheet the XSLT workloads run on its documents: a file in `stylesheets/`, or one another dataset fetches; a dataset without one runs none of them. */
  readonly stylesheet?: string | FetchedStylesheet;
  readonly sources: readonly Source[];
}

/** A dataset ready to run. */
export interface Dataset extends Omit<DatasetSpec, 'configuration'> {
  readonly name: string;
  readonly configuration: Configuration;
  readonly directory: string;
  /** The absolute paths of the documents the workloads read. */
  readonly documents: readonly string[];
  /** How many of the files `documentPattern` selects were left out in preparation, by xmllint or Xerces. */
  readonly leftOut: number;
  /** What the XSLT workloads read beside each document, when it has a stylesheet. */
  readonly xslt?: Pick<Input, 'stylesheet' | 'stylesheetRoot' | 'catalog' | 'documentRoot'> | undefined;
}

/** A document preparation left out, and why. */
interface Rejection {
  readonly document: string;
  readonly error: string;
}

/** The documents preparation checked: those Xerces accepts and reads as exemplar does, and the others with why they were left out. */
interface Inventory {
  readonly documents: readonly string[];
  readonly rejected: readonly Rejection[];
}

/** How far into a document its DOCTYPE is looked for. */
const DOCTYPE_SEARCH_LENGTH = 2000;

/** How a tool is run whose output is kept and whose errors go into the message of a failure. */
const PIPED = { stdio: 'pipe', maxBuffer: BYTES_PER_GIB } as const;

/** How a synthetic dataset's size is written. */
const THOUSAND = 1000;
const MILLION = 1_000_000;

/** How a dataset's documents are read unless its spec says otherwise. */
const DEFAULT_CONFIGURATION: Configuration = 'standalone';

/** The file, beside a dataset's own, that lists the documents preparation accepted. */
const INVENTORY_FILE = '.inventory.json';

/** The XMark generator's source file, kept with the dataset so its hash is checked. */
const XMLGEN_SOURCE = 'unix.c';

/** The datasets `datasets.json` describes, by name. */
const SPECS = readJson<Readonly<Record<string, DatasetSpec>>>(PACKAGE, 'datasets.json');

/** What the synthetic datasets' names start with, before their number of elements. */
export const SYNTHETIC_PREFIX = 'synthetic-';

/** Every dataset name: the public ones and the synthetic scaling series. */
export function datasetNames(): string[] {
  return [...Object.keys(SPECS), ...SCALING_SERIES.map((size) => `${SYNTHETIC_PREFIX}${size}`)];
}

/** The spec of a dataset, or undefined for one neither `datasets.json` nor the synthetic series knows. */
export function specOf(name: string): DatasetSpec | undefined {
  if (!name.startsWith(SYNTHETIC_PREFIX)) return SPECS[name];
  const elements = Number(name.slice(SYNTHETIC_PREFIX.length));
  const size = elements >= MILLION ? `${elements / MILLION} M` : `${elements / THOUSAND} K`;
  return {
    title: `Synthetic, ${size} elements`,
    summary:
      'A generated document shaped like technical documentation. The series runs at two sizes, and a library whose speed drops as documents grow shows it here.',
    about: [
      'Built by a generator with a fixed seed, so every run reads the same bytes.',
      'On average 1.2 attributes per element, text in 60% of elements, an entity reference in 5% of text runs and a non-ASCII word in 1% of them.',
    ],
    version: 'seed 1',
    license: 'generated',
    documentPattern: String.raw`^document\.xml$`,
    sources: [{ kind: 'synthetic', elements }],
  };
}

/** The predicate for whether a dataset's documents include a file, by its relative path. */
function documentPredicate(spec: DatasetSpec): (relative: string) => boolean {
  const pattern = spec.documentPattern === undefined ? undefined : new RegExp(spec.documentPattern);
  return (relative) => pattern?.test(relative) === true;
}

/** Lists a dataset's files as relative paths, in order, without those preparation writes beside them. */
function datasetFiles(directory: string): string[] {
  return filesBelow(directory)
    .filter((file) => path.basename(file) !== COMPLETE_MARKER && path.basename(file) !== INVENTORY_FILE)
    .toSorted(byCodeUnit);
}

/** Downloads an archive and extracts the files it selects. */
async function fetchArchive(source: Omit<ArchiveSource, 'kind'>, directory: string): Promise<void> {
  const include = new RegExp(source.include);
  const exclude = source.exclude === undefined ? undefined : new RegExp(source.exclude);
  const read = source.url.endsWith('.zip') ? readZip : readTar;
  for (const entry of read(await download(source.url))) {
    const relative = entry.path.slice(entry.path.indexOf('/') + 1);
    if (include.test(relative) && !exclude?.test(relative)) writeBelow(directory, relative, entry.data);
  }
}

/** Fetches each file of a files source. */
async function fetchFiles(source: FilesSource, directory: string): Promise<void> {
  for (const file of source.files) {
    // eslint-disable-next-line no-await-in-loop -- one download at a time, sparing the servers
    writeBelow(directory, path.join(source.target ?? '', file), await download(new URL(file, source.base).href));
  }
}

/** Compiles CWI's xmlgen and generates one document per factor. */
async function generateXmark(source: XmarkSource, directory: string): Promise<void> {
  const tools = path.join(DATA, 'tools', 'xmark');
  mkdirSync(tools, { recursive: true });
  writeBelow(directory, XMLGEN_SOURCE, await download(source.url));
  const binary = path.join(tools, 'xmlgen');
  // Fused multiply-add changes the output on some CPUs, so it is off to give every machine the same bytes.
  execFileSync(
    '/usr/bin/cc',
    ['-O2', '-ffp-contract=off', '-w', '-o', binary, path.join(directory, XMLGEN_SOURCE)],
    PIPED
  );
  for (const factor of source.factors) {
    execFileSync(binary, ['-f', String(factor), '-o', path.join(directory, `xmark-${factor}.xml`)], PIPED);
  }
}

/** Turns every LF not already after a CR into CRLF. */
function toCrlf(bytes: Buffer): Buffer {
  return Buffer.from(bytes.toString('latin1').replaceAll(/(?<!\r)\n/g, '\r\n'), 'latin1');
}

/** xmllint's first error, on one line, without the directory it ran in. */
function firstError(stderr: string, directory: string): string {
  const lines = stderr.split('\n').filter((line) => line.trim() !== '');
  const line = lines.find((text) => /error/i.test(text)) ?? lines[0] ?? 'failed';
  const prefix = directory + path.sep;
  return `xmllint: ${line.replaceAll(prefix, '').trim()}`;
}

/** Rewrites a document with xmllint, which reads its DTDs through the catalogs and so checks it; returns what it reports on failing. */
function rewrite(
  file: string,
  target: string,
  options: readonly string[],
  catalogs: readonly string[]
): string | undefined {
  const result = spawnSync(XMLLINT, [...options, '--output', target, file], {
    env: { ...process.env, XML_CATALOG_FILES: catalogs.join(' ') },
    encoding: 'latin1',
  });
  if (result.error) throw new Error(`Running xmllint failed: ${result.error.message}`);
  if (result.status === 0) {
    if (!existsSync(target)) throw new Error(`xmllint accepted ${file} but wrote nothing`);
    return undefined;
  }
  rmSync(target, { force: true });
  return result.stderr;
}

/** Builds a derived copy of another dataset; returns the documents xmllint fails on, which it leaves out. */
async function deriveCopy(source: DerivedSource, spec: DatasetSpec, directory: string): Promise<Rejection[]> {
  const original = await ensureDataset(source.dataset);
  const isDocument = documentPredicate(spec);
  const files = datasetFiles(original.directory);
  if (source.transform === 'copy' || source.transform === 'crlf') {
    const include = new RegExp(source.include ?? '');
    for (const relative of files.filter((name) => include.test(name))) {
      const bytes = readFileSync(path.join(original.directory, relative));
      writeBelow(directory, relative, source.transform === 'crlf' && isDocument(relative) ? toCrlf(bytes) : bytes);
    }
    return [];
  }
  // --nsclean declares each namespace once rather than on every element; UTF-8 output can hold every character.
  const options = ['--noent', '--loaddtd', '--nsclean', '--nonet', '--encode', 'UTF-8'];
  // A simplified copy also drops the DOCTYPE, so that it is plain XML.
  if (source.transform === 'simplified') options.push('--dropdtd');
  const rejected: Rejection[] = [];
  const catalogs = files.filter((relative) => path.basename(relative) === 'catalog.xml');
  for (const relative of files.filter((name) => isDocument(name))) {
    const file = path.join(original.directory, relative);
    // Documents without a DOCTYPE are left out: most are fragments that other documents include.
    if (!/<!DOCTYPE/.test(readFileSync(file, 'latin1').slice(0, DOCTYPE_SEARCH_LENGTH))) continue;
    // The catalogs in the document's own top folder come first, so that a translation finds its own entities.
    const top = `${relative.split(path.sep)[0]}${path.sep}`;
    const ordered = [
      ...catalogs.filter((catalog) => catalog.startsWith(top)),
      ...catalogs.filter((catalog) => !catalog.startsWith(top)),
    ];
    const target = path.join(directory, relative);
    mkdirSync(path.dirname(target), { recursive: true });
    const stderr = rewrite(
      file,
      target,
      options,
      ordered.map((catalog) => path.join(original.directory, catalog))
    );
    if (stderr !== undefined) rejected.push({ document: relative, error: firstError(stderr, original.directory) });
  }
  return rejected;
}

/** The processing instructions DITA-OT writes with the absolute path of its temporary folder, which nothing in the HTML5 step outputs. */
const WORK_DIRECTORY_PIS = /<\?workdir(?:-uri)?\s[^?]*\?>/g;

/** Preprocesses a map with DITA-OT and keeps the topics from its temporary folder, without their absolute paths. */
async function preprocessDita(source: DitaSource, directory: string): Promise<void> {
  const original = await ensureDataset(source.dataset);
  // The DITA-OT release is unpacked below `tools/`, once.
  const toolkit = path.join(DATA, 'tools', path.basename(source.toolkit, '.zip'));
  await prepareOnce(toolkit, (stagingDirectory) =>
    fetchArchive({ url: source.toolkit, include: '' }, stagingDirectory)
  );
  using tempDirectory = mkdtempDisposableSync(path.join(tmpdir(), 'dita-'));
  const temp = path.join(tempDirectory.path, 'temp');
  // An HTML5 build keeps, in its temporary folder, the topics as its HTML5 step reads them.
  execFileSync(
    '/bin/sh',
    [
      path.join(toolkit, 'bin', 'dita'),
      `--input=${path.join(original.directory, source.map)}`,
      '--format=html5',
      ...(source.filter === undefined ? [] : [`--filter=${path.join(original.directory, source.filter)}`]),
      `--output=${path.join(tempDirectory.path, 'out')}`,
      `--temp=${temp}`,
      '--clean.temp=no',
      '--generate-debug-attributes=false',
    ],
    PIPED
  );
  for (const relative of filesBelow(temp).filter((name) => name.endsWith('.dita'))) {
    const text = readFileSync(path.join(temp, relative), 'utf8').replaceAll(WORK_DIRECTORY_PIS, '');
    writeBelow(directory, relative, text);
  }
}

/** Where a generated source is written: its path, or its numbered copies, such as `document-1.xml`. */
function generatedPaths(source: GeneratedSource): string[] {
  if (source.copies === undefined) return [source.path];
  const { name, ext } = path.parse(source.path);
  return Array.from({ length: source.copies }, (_, i) =>
    path.join(path.dirname(source.path), `${name}-${i + 1}${ext}`)
  );
}

/** Runs one source of a dataset into its directory; returns the documents a transform left out. */
async function prepareSource(source: Source, spec: DatasetSpec, directory: string): Promise<Rejection[]> {
  const write = (file: string, text: string): void => writeBelow(directory, file, text);
  if (source.kind === 'derived') return deriveCopy(source, spec, directory);
  if (source.kind === 'archive') await fetchArchive(source, directory);
  else if (source.kind === 'files') await fetchFiles(source, directory);
  else if (source.kind === 'xmark') await generateXmark(source, directory);
  else if (source.kind === 'dita') await preprocessDita(source, directory);
  else if (source.kind === 'synthetic') write('document.xml', generateSyntheticDocument(source.elements));
  else for (const target of generatedPaths(source)) write(target, source.text);
  return [];
}

/** Checks every file against the dataset's manifest, or writes the manifest when pinning. */
function verify(name: string, directory: string, pinning: boolean): void {
  const manifest = path.join(PACKAGE, 'datasets', `${name}.json`);
  const hashes: Readonly<Record<string, string>> = Object.fromEntries(
    datasetFiles(directory).map((file) => [file, sha256(readFileSync(path.join(directory, file)))])
  );
  if (pinning) {
    writeJson(manifest, hashes, 1);
    return;
  }
  const pinned = readJson<Record<string, string>>(manifest);
  const wrong = [...new Set([...Object.keys(pinned), ...Object.keys(hashes)])].filter(
    (file) => pinned[file] !== hashes[file]
  );
  if (wrong.length > 0) throw new Error(`${name}: ${wrong.length} files differ from the manifest, such as ${wrong[0]}`);
}

/** Where Xerces reads a document differently from exemplar; undefined when they agree, or when either rejects it. */
async function parserDifference(
  xerces: XmlParser,
  file: string,
  dataset: Pick<Dataset, 'configuration' | 'directory'>
): Promise<string | undefined> {
  const [actual, expected] = await Promise.all([
    canonicalOutput(xerces, file, dataset),
    canonicalOutput(exemplarAdapter, file, dataset),
  ]);
  if (actual === undefined || expected === undefined || actual === expected) return undefined;
  return `Xerces reads it differently from exemplar ${differenceDetail(actual, expected)}`;
}

/** Checks documents, by relative path, with the JDK's Xerces: it must accept each one and read it as exemplar does. */
export async function createInventory(
  documents: readonly string[],
  dataset: Pick<Dataset, 'configuration' | 'directory'>
): Promise<Inventory> {
  const verdicts = new Harness('bench.Inventory');
  const xerces = createXercesAdapter();
  const accepted: string[] = [];
  const rejected: Rejection[] = [];
  for (const document of documents) {
    const file = path.join(dataset.directory, document);
    // eslint-disable-next-line no-await-in-loop -- one document at a time, keeping one's output in memory
    const verdict = await verdicts.ask<string>(file);
    // eslint-disable-next-line no-await-in-loop -- as above
    const error = verdict === 'ok' ? await parserDifference(xerces, file, dataset) : verdict;
    if (error === undefined) accepted.push(document);
    else rejected.push({ document, error });
  }
  return { documents: accepted, rejected };
}

/** Writes the inventory of the documents a dataset selects, with those its transforms left out. */
async function writeInventory(spec: DatasetSpec, directory: string, leftOut: readonly Rejection[]): Promise<void> {
  const candidates = datasetFiles(directory).filter(documentPredicate(spec));
  if (candidates.length === 0 && leftOut.length === 0) return;
  const { configuration = DEFAULT_CONFIGURATION } = spec;
  const { documents, rejected } = await createInventory(candidates, { configuration, directory });
  const inventory: Inventory = { documents, rejected: [...leftOut, ...rejected] };
  writeJson(path.join(directory, INVENTORY_FILE), inventory, 1);
}

/** The bytes a workload reads for a document: the document, and in a dataset read with its DTDs, the files that are not documents. */
export function inputBytes(dataset: Dataset, file: string): number {
  const own = statSync(file).size;
  if (dataset.configuration === 'standalone') return own;
  const documents = new Set(dataset.documents);
  const others = datasetFiles(dataset.directory)
    .map((relative) => path.join(dataset.directory, relative))
    .filter((other) => !documents.has(other));
  return own + sum(others.map((other) => statSync(other).size));
}

/** Returns a dataset, fetching or building it first if needed; pinning writes its manifest instead of checking it. */
export async function ensureDataset(name: string, pinning = false): Promise<Dataset> {
  const spec = specOf(name);
  if (!spec) throw new Error(`No dataset named ${name} in datasets.json`);
  const directory = path.join(DATA, name);
  const prepare = async (stagingDirectory: string): Promise<void> => {
    const rejected: Rejection[] = [];
    // eslint-disable-next-line no-await-in-loop -- a derived source reads what the sources before it wrote
    for (const source of spec.sources) rejected.push(...(await prepareSource(source, spec, stagingDirectory)));
    if (spec.sources.every(({ kind }) => PINNED.has(kind))) verify(name, stagingDirectory, pinning);
    await writeInventory(spec, stagingDirectory, rejected);
  };
  await prepareOnce(directory, prepare, pinning);
  // A dataset that only supplies files to others has no inventory, and so no documents.
  const file = path.join(directory, INVENTORY_FILE);
  const inventory: Inventory = existsSync(file) ? readJson(file) : { documents: [], rejected: [] };
  return {
    ...spec,
    name,
    configuration: spec.configuration ?? DEFAULT_CONFIGURATION,
    directory,
    documents: inventory.documents.map((relative) => path.join(directory, relative)),
    leftOut: inventory.rejected.length,
    xslt: await xsltInputOf(spec, directory),
  };
}

/** What a dataset's XSLT workloads read: a stylesheet in `stylesheets/`, or in the dataset that fetches it, which is fetched first if needed. */
async function xsltInputOf({ stylesheet }: DatasetSpec, documentRoot: string): Promise<Dataset['xslt']> {
  if (stylesheet === undefined) return undefined;
  if (typeof stylesheet === 'string')
    return { stylesheet: path.join(STYLESHEETS, stylesheet), stylesheetRoot: STYLESHEETS, documentRoot };
  const { directory } = await ensureDataset(stylesheet.dataset);
  const catalog = stylesheet.catalog === undefined ? {} : { catalog: path.join(directory, stylesheet.catalog) };
  return { stylesheet: path.join(directory, stylesheet.path), stylesheetRoot: directory, ...catalog, documentRoot };
}
