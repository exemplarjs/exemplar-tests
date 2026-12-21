import { readFileSync, statSync } from 'node:fs';
import {
  type Adapter,
  type Input,
  type PassTimes,
  TREE_WORKLOADS,
  type Workload,
  decode,
  getAndResetQueryTimes,
} from '@exemplarjs/adapters';
import { BYTES_PER_KIB, commandArguments, sum } from '@exemplarjs/test-common';
import { answer } from './answer.ts';
import { type Dataset, ensureDataset, inputBytes } from './datasets.ts';
import { createAdapter, getAdapter } from './libraries.ts';

/** The timed pass's result for one document: its index among the dataset's documents, its size, its time and what the adapter counted, 0 where it threw. */
interface DocumentTimes {
  readonly index: number;
  readonly bytes: number;
  readonly ms: number;
  readonly failed: boolean;
  readonly count: number;
}

/** The untimed passes each library makes before its timed one, unless the bench is told otherwise. */
export const DEFAULT_WARMUPS = 1;

/** What one worker process measured: its warm-up passes, then one timed pass. */
export interface Measurement {
  readonly ms: number;
  readonly documents: number;
  readonly errors: number;
  readonly heapUsed: number;
  readonly maxRss: number;
  /** For `tree` and `xdm`: the heap and external memory every document's tree holds, all retained at once. */
  readonly retained?: number | undefined;
  /** Left out of the report's rounds once the harness has summed it over the documents each comparison needs. */
  readonly perDocument: readonly DocumentTimes[];
  /** For `axes`: the timed pass's milliseconds for each query, summed over the documents. */
  readonly queryMs?: readonly number[] | undefined;
}

/** The sizes of the documents the `small` workload reads, in bytes. */
const SMALL_MIN_BYTES = 2048;
const SMALL_MAX_BYTES = 20_480;

/** Whether a document is the size the `small` workload reads: 2–20 KB. */
export function isSmall(file: string): boolean {
  const { size } = statSync(file);
  return size >= SMALL_MIN_BYTES && size <= SMALL_MAX_BYTES;
}

/** An input with its index among the dataset's documents and its size in bytes. */
interface IndexedInput extends Input {
  readonly index: number;
  readonly size: number;
}

/** Loads documents into memory before timing; a document that cannot be decoded is left out. */
function load(dataset: Dataset, workload: Workload): IndexedInput[] {
  const inputs: IndexedInput[] = [];
  for (const [index, file] of dataset.documents.entries()) {
    if (workload === 'stream') {
      inputs.push({ path: file, bytes: new Uint8Array(0), index, size: statSync(file).size });
      continue;
    }
    if (workload === 'small' && !isSmall(file)) continue;
    // `compile` and `xslt-compile` need only the dataset's query set or stylesheet, which its first document stands for.
    if ((workload === 'compile' || workload === 'xslt-compile') && inputs.length > 0) break;
    const bytes = readFileSync(file);
    try {
      // Every library starts from the bytes; a document no decoder accepts cannot be given to the libraries that read strings.
      decode(bytes);
      inputs.push({ path: file, bytes, index, size: inputBytes(dataset, file), ...dataset.xslt });
    } catch {
      // Left out for every library.
    }
  }
  return inputs;
}

/**
 * Makes a new adapter and prepares every input for it, so that a pass shares nothing with an earlier one. What it
 * prepared for an input is undefined where it prepares nothing, and null where it failed.
 */
async function setUp(name: string, workload: Workload, inputs: readonly Input[]) {
  const adapter = createAdapter(name);
  // A document the adapter cannot prepare fails when it is run, and is counted as an error.
  const prepared = await Promise.all(
    inputs.map((input) => Promise.try(() => adapter.prepare?.(workload, input)).catch(() => null))
  );
  return { adapter, prepared };
}

/** Per-document results, each starting at 0: time, 1 if the document threw, and what the adapter counted. */
function emptyResults(length: number): { ms: number[]; failed: number[]; counts: number[] } {
  const zeros = (): number[] => Array.from({ length }, () => 0);
  return { ms: zeros(), failed: zeros(), counts: zeros() };
}

/** Runs a workload over every input once, recording each input's results. */
async function runPass(
  { adapter, prepared }: Awaited<ReturnType<typeof setUp>>,
  workload: Workload,
  inputs: readonly Input[],
  out: ReturnType<typeof emptyResults>
): Promise<void> {
  for (const [i, input] of inputs.entries()) {
    const start = performance.now();
    try {
      const result = adapter.run(workload, input, prepared[i]);
      // eslint-disable-next-line no-await-in-loop -- each measurement is timed alone
      out.counts[i] = typeof result === 'number' ? result : await result;
    } catch {
      out.failed[i] = 1;
    }
    out.ms[i] = performance.now() - start;
  }
}

/** Collects garbage, then again after a turn of the event loop, so that native memory freed by finalizers is gone too. */
async function collectGarbage(): Promise<void> {
  globalThis.gc?.();
  await new Promise((resolve) => setImmediate(resolve));
  globalThis.gc?.();
}

/** Times a library in this process: `warmups` untimed passes, then the timed one. */
async function timeInProcess(
  name: string,
  workload: Workload,
  inputs: readonly Input[],
  warmups: number
): Promise<PassTimes> {
  for (let warmup = 0; warmup < warmups; warmup++) {
    // eslint-disable-next-line no-await-in-loop -- passes run one at a time
    await runPass(await setUp(name, workload, inputs), workload, inputs, emptyResults(inputs.length));
  }
  // The warm-up passes' query times are dropped.
  getAndResetQueryTimes();
  // No garbage is collected before timing, as a forced collection can throw away V8's optimized code.
  const setup = await setUp(name, workload, inputs);
  const times = emptyResults(inputs.length);
  const start = performance.now();
  await runPass(setup, workload, inputs, times);
  const totalMs = performance.now() - start;
  const queryMs = getAndResetQueryTimes();
  await collectGarbage();
  const { heapUsed } = process.memoryUsage();
  const measuresTrees = TREE_WORKLOADS.has(workload) && setup.adapter.build !== undefined;
  return {
    ...times,
    totalMs,
    heapUsed,
    ...(measuresTrees && { retained: await measureRetainedMemory(createAdapter(name), workload, inputs) }),
    ...(queryMs.length > 0 && { queryMs }),
    maxRss: process.resourceUsage().maxRSS * BYTES_PER_KIB,
  };
}

/** Measures one library on one workload and dataset, here or, for one such as a JVM's that times itself, in a process of its own. */
export async function measureLibrary(
  name: string,
  workload: Workload,
  dataset: Dataset,
  warmups: number
): Promise<Measurement> {
  const inputs = load(dataset, workload);
  const times =
    (await getAdapter(name).timeAll?.(workload, inputs, warmups)) ??
    (await timeInProcess(name, workload, inputs, warmups));
  return {
    ms: times.totalMs ?? sum(times.ms),
    documents: inputs.length,
    errors: sum(times.failed),
    heapUsed: times.heapUsed,
    maxRss: times.maxRss ?? 0,
    retained: times.retained,
    queryMs: times.queryMs,
    perDocument: inputs.map(({ index, size }, i) => ({
      index,
      bytes: size,
      ms: times.ms[i] ?? 0,
      failed: times.failed[i] === 1,
      count: times.counts[i] ?? 0,
    })),
  };
}

/** The memory in use: the heap, native memory V8 is told of, and native memory the library reports itself. */
function memoryInUse(adapter: Adapter): number {
  const { heapUsed, external } = process.memoryUsage();
  return heapUsed + external + (adapter.nativeMemory?.() ?? 0);
}

/** The trees being measured, retained here so that nothing collects them before the measurement. */
let retainedTrees: unknown[] = [];

/**
 * Measures the memory the trees of every input hold while all are retained. Each tree is built from the document's
 * bytes, as when timed, so text a library decodes and a tree keeps hold of counts against it.
 */
async function measureRetainedMemory(adapter: Adapter, workload: Workload, inputs: readonly Input[]): Promise<number> {
  await collectGarbage();
  const before = memoryInUse(adapter);
  for (const input of inputs) {
    try {
      // eslint-disable-next-line no-await-in-loop -- trees are built one at a time, as a reader builds them
      retainedTrees.push(await adapter.build?.(input, workload));
    } catch {
      // A document the library throws on holds no tree.
    }
  }
  await collectGarbage();
  const retained = retainedTrees.length === 0 ? 0 : memoryInUse(adapter) - before;
  retainedTrees = [];
  return retained;
}

if (import.meta.main) {
  const [libraryName = '', workload = 'read', datasetName = '', warmups = `${DEFAULT_WARMUPS}`] = commandArguments();
  await answer(async () =>
    measureLibrary(libraryName, workload as Workload, await ensureDataset(datasetName), Number(warmups))
  );
}
