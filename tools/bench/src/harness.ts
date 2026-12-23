import { fileURLToPath } from 'node:url';
import { type Workload, decode } from '@exemplarjs/adapters';
import { BYTES_PER_MB, NANOSECONDS_PER_MILLISECOND, runCommand, sum } from '@exemplarjs/test-common';
import type { Correctness } from './correctness.ts';
import type { Dataset } from './datasets.ts';
import { getAdapter } from './libraries.ts';
import type { Measurement } from './worker.ts';

/** A library timed only on the documents it reads correctly. */
export interface FairTiming {
  /** The documents this workload reads that the reference accepts and, for other libraries, read while timed; and their size. */
  readonly eligibleDocuments: number;
  readonly eligibleBytes: number;
  /** Of those, the documents the library read correctly without throwing, and their size. */
  readonly documents: number;
  /** Of the eligible documents, those whose timed count differed from exemplar's, in the workloads whose counts are checked. */
  readonly miscounted?: number | undefined;
  readonly bytes: number;
  /** The library's best round over those documents. */
  readonly bestMs: number;
}

/** One library's rounds on one workload and dataset, summarized. */
export interface Summary {
  readonly library: string;
  readonly version: string;
  readonly workload: Workload;
  readonly dataset: string;
  readonly rounds: readonly Omit<Measurement, 'perDocument' | 'queryMs'>[];
  readonly bestMs: number;
  readonly medianMs: number;
  /** The spread between rounds, as a share of the best. */
  readonly noise: number;
  readonly documents: number;
  /** Documents the library threw on. */
  readonly errors: number;
  /** Left out when the library threw on every document, since the time then measures nothing. */
  readonly nsPerEvent?: number | undefined;
  /** For `tree` and `xdm`: the least memory the dataset's trees held in any round, in MB. */
  readonly retainedMB?: number | undefined;
  /** Speed on the documents the library reads correctly; left out when output was not checked. */
  readonly fair?: FairTiming | undefined;
  /** For `compile` and `xslt-compile`: how many expressions or stylesheets one pass compiled. */
  readonly compilations?: number | undefined;
  /** For `axes`: each query's best time over the rounds, in ms. */
  readonly queryMs?: readonly number[] | undefined;
}

/** The rounds each library runs, unless the bench is told otherwise. */
export const DEFAULT_ROUNDS = 3;

/** How many rounds each library runs, and how many untimed passes each round makes before its timed one. */
export interface Timing {
  readonly rounds: number;
  readonly warmups: number;
}

/** Room for the largest datasets' trees, which the default heap limit does not hold. */
const HEAP_LIMIT = '--max-old-space-size=16384';
/** The heap a worker starts with, as Saxon-HE's JVM does, so a short timed pass does not depend on when V8 first grows it. */
const INITIAL_HEAP = '--initial-old-space-size=1024';

/** Runs a script of this package in a fresh process, with any input on its stdin, and parses the JSON it prints. */
export async function runScript<T>(script: string, args: readonly string[], input?: string): Promise<T> {
  const file = fileURLToPath(new URL(script, import.meta.url));
  const command = ['--expose-gc', HEAP_LIMIT, INITIAL_HEAP, file, ...args];
  return JSON.parse(await runCommand(process.execPath, command, input)) as T;
}

/** A markup start, and a text run between markup that holds anything but blanks and control characters. */
const MARKUP_START = /</g;
const TEXT_RUN = />[^!-\uFFFF]*[!-;=?-\uFFFF][^<>]*</g;

/** Counts a document's events by a rule no library supplies: each markup start and each non-blank text run. */
export function countEvents(bytes: Uint8Array): number {
  try {
    const text = decode(bytes);
    // eslint-disable-next-line prefer-regexp-exec -- false positive, expressions use /g
    return [MARKUP_START, TEXT_RUN].reduce((events, pattern) => events + (text.match(pattern)?.length ?? 0), 0);
  } catch {
    // A document no decoder accepts has no events to count.
    return 0;
  }
}

/** What a list is split in two by, to find its middle, and the middle two values averaged by. */
const HALVES = 2;

/** The middle value of a list of numbers, or the mean of the middle two. */
function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = (sorted.length - 1) / HALVES;
  return ((sorted[Math.floor(middle)] ?? 0) + (sorted[Math.ceil(middle)] ?? 0)) / HALVES;
}

/** The workloads whose timed counts must equal exemplar's: those that follow the rule in the adapters' `content.ts`, `xpath`'s item counts and the sum of `axes`'s results. */
export const COUNTED_WORKLOADS: ReadonlySet<Workload> = new Set(['read', 'small', 'stream', 'dtd', 'xpath', 'axes']);

/** Whether a library threw on a document, by its position in `perDocument`, in any round. */
function anyRoundThrew(rounds: readonly Measurement[], position: number): boolean {
  return rounds.some(({ perDocument }) => perDocument[position]?.failed);
}

/**
 * Times a library on the documents it reads correctly. Every library reads the same documents in the same order in
 * every round, so one position in `perDocument` is one document throughout.
 */
function fairTiming(
  name: string,
  workload: Workload,
  measurementsByLibrary: ReadonlyMap<string, readonly Measurement[]>,
  { accepted, correct }: Correctness
): FairTiming | undefined {
  const own = measurementsByLibrary.get(name) ?? [];
  const reference = measurementsByLibrary.get('exemplar') ?? [];
  // A library that reads as another is judged by that one's output.
  const correctDocuments = correct.get(getAdapter(name).parsesAs ?? name);
  if (own[0] === undefined || correctDocuments === undefined) return undefined;
  const countsChecked = COUNTED_WORKLOADS.has(workload) && reference.length > 0;
  const eligible = own[0].perDocument
    .map(({ index, bytes, count }, position) => {
      const failed = anyRoundThrew(own, position);
      const miscounted = countsChecked && count !== reference[0]?.perDocument[position]?.count;
      return {
        index,
        position,
        bytes,
        miscounted: miscounted && !failed,
        read: correctDocuments[index] && !failed && !miscounted,
      };
    })
    // A document the reference threw on while timed counts against the reference only: it judges no other library.
    .filter(({ index, position }) => accepted[index] && (name === 'exemplar' || !anyRoundThrew(reference, position)));
  const read = eligible.filter((document) => document.read);
  return {
    eligibleDocuments: eligible.length,
    eligibleBytes: sum(eligible.map(({ bytes }) => bytes)),
    documents: read.length,
    miscounted: countsChecked ? eligible.filter(({ miscounted }) => miscounted).length : undefined,
    bytes: sum(read.map(({ bytes }) => bytes)),
    bestMs: Math.min(...own.map(({ perDocument }) => sum(read.map(({ position }) => perDocument[position]?.ms ?? 0)))),
  };
}

/** Each query's best time over the rounds, where queries were timed. */
function bestByQuery(rounds: readonly Measurement[]): number[] | undefined {
  const timed = rounds.flatMap(({ queryMs }) => (queryMs === undefined ? [] : [queryMs]));
  return timed[0]?.map((_, index) => Math.min(...timed.map((times) => times[index] ?? Infinity)));
}

/** Runs every library's round 1, then every library's round 2, and so on, and summarizes each library. */
export async function measureLibraries(
  libraries: readonly string[],
  workload: Workload,
  dataset: Dataset,
  { rounds, warmups }: Timing,
  correctness?: Correctness
): Promise<Summary[]> {
  const measurementsByLibrary = new Map<string, Measurement[]>(libraries.map((name) => [name, []]));
  for (let round = 0; round < rounds; round++) {
    // Each round starts one library further on, so that no library always runs first.
    const start = round % libraries.length;
    for (const name of [...libraries.slice(start), ...libraries.slice(0, start)]) {
      // A fresh process for each, so that no library's compiled code or heap affects another's.
      const args = [name, workload, dataset.name, `${warmups}`];
      // eslint-disable-next-line no-await-in-loop -- each measurement is timed alone
      measurementsByLibrary.get(name)?.push(await runScript<Measurement>('worker.ts', args));
    }
  }
  const events = correctness?.events ?? 0;
  return libraries.map((name) => {
    const measurements = measurementsByLibrary.get(name) ?? [];
    const times = measurements.map(({ ms }) => ms);
    const bestMs = Math.min(...times);
    const { documents = 0, errors = 0, perDocument = [] } = measurements[0] ?? {};
    const parsed = errors < documents;
    const retained = measurements.flatMap((measurement) => measurement.retained ?? []);
    // For `compile` and `xslt-compile`, each document's count is the expressions or stylesheets it compiled.
    const isCompileWorkload = workload === 'compile' || workload === 'xslt-compile';
    return {
      library: name,
      version: getAdapter(name).version,
      workload,
      dataset: dataset.name,
      rounds: measurements.map(({ perDocument: _documents, queryMs: _queries, ...measurement }) => measurement),
      bestMs,
      medianMs: median(times),
      noise: (Math.max(...times) - bestMs) / bestMs,
      documents,
      errors,
      nsPerEvent: parsed && events > 0 ? (bestMs * NANOSECONDS_PER_MILLISECOND) / events : undefined,
      retainedMB: parsed && retained.length > 0 ? Math.min(...retained) / BYTES_PER_MB : undefined,
      fair: correctness && fairTiming(name, workload, measurementsByLibrary, correctness),
      compilations: parsed && isCompileWorkload ? sum(perDocument.map(({ count }) => count)) : undefined,
      queryMs: bestByQuery(measurements),
    };
  });
}
