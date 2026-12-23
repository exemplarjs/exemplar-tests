import type { Workload } from '@exemplarjs/adapters';
import { BYTES_PER_MB, MILLISECONDS_PER_SECOND, sum } from '@exemplarjs/test-common';
import type { FairTiming, Summary } from '../harness.ts';
import type { BenchReport } from '../report.ts';
import type { Test } from './pages.ts';

/** How much of a dataset a library read correctly, by size: all, at least 95%, at least half, or less. */
type Coverage = 'all' | 'most' | 'half' | 'failed';

/** How the report names each library, where its package name is not the name people know it by. */
const TITLES: Readonly<Record<string, string>> = {
  'exemplar-async': 'exemplar (async)',
  'saxon-he': 'Saxon-HE (Java)',
  'saxon-js-2': 'Saxon-JS 2',
  xerces: 'Xerces (Java)',
};

/** The name the report gives a library. */
export function libraryTitle(name: string): string {
  return TITLES[name] ?? name;
}

/** Whether a library is exemplar itself or another way of running it, such as its async API or a baseline build. */
export function isExemplar(name: string): boolean {
  return name.startsWith('exemplar');
}

/** What a library sorts by: exemplar and its variants first, then the others by name. */
function sortKey(name: string): string {
  return isExemplar(name) ? ` ${name}` : name.replace(/^@/, '').toLowerCase();
}

/** Libraries in the order the report shows them, each once. */
export function ordered(libraries: Iterable<string>): string[] {
  return [...new Set(libraries)].toSorted((a, b) => sortKey(a).localeCompare(sortKey(b)));
}

/** The results on a workload. */
export function resultsOf(report: BenchReport, workload: Workload): Summary[] {
  return report.summaries.filter((summary) => summary.workload === workload);
}

/** The libraries with results, in the order the report shows them. */
export function librariesIn(results: readonly Summary[]): string[] {
  return ordered(results.map((summary) => summary.library));
}

/** Below these shares of a dataset, by size, a partial reading shows red rather than orange, and FAILED rather than red. */
const MOST_THRESHOLD = 0.95;
const HALF_THRESHOLD = 0.5;

/** The share of the documents a library could be judged on that it read correctly, by size. */
export function correctShare(fair: FairTiming): number {
  return fair.eligibleBytes === 0 ? 0 : fair.bytes / fair.eligibleBytes;
}

/** How much of a dataset a library read correctly, by size. */
function coverageOf(fair: FairTiming | undefined): Coverage {
  if (fair === undefined || fair.documents === fair.eligibleDocuments) return 'all';
  const read = correctShare(fair);
  if (read < HALF_THRESHOLD) return 'failed';
  return read < MOST_THRESHOLD ? 'half' : 'most';
}

/** An amount per second, or 0 when there is nothing to time. */
function perSecond(amount: number, ms: number): number {
  return ms <= 0 ? 0 : amount / (ms / MILLISECONDS_PER_SECOND);
}

/** One result's value in a test, and how much of the dataset it covers. */
export interface Reading {
  /** A speed, a compiling rate or an amount of memory; 0 where there is none, or it covers too little to show. */
  readonly value: number;
  readonly coverage: Coverage;
}

/** Reads one result's value in a test. */
export function readingOf(test: Test, { fair, retainedMB = 0, compilations = 0, bestMs }: Summary): Reading {
  // Compiling runs over a one-element document, so how well the dataset was read does not matter.
  if (test.unit === 'compile-rate') return { value: perSecond(compilations, bestMs), coverage: 'all' };
  const coverage = coverageOf(fair);
  if (coverage === 'failed') return { value: 0, coverage };
  if (test.unit === 'memory') return { value: retainedMB, coverage };
  return { value: fair === undefined ? 0 : perSecond(fair.bytes / BYTES_PER_MB, fair.bestMs), coverage };
}

/** One library's reading on one dataset. */
export interface DatasetReading extends Reading {
  readonly library: string;
  readonly dataset: string;
}

/** One library's typical speed against exemplar's over the datasets both have a speed on. */
export interface RelativeSpeed {
  readonly library: string;
  /** The geometric mean of the speeds; 1 for exemplar. */
  readonly ratio: number;
  /** Whether any of those datasets was read only in part. */
  readonly partial: boolean;
  /** Its speed on each dataset divided by exemplar's. */
  readonly speeds: readonly DatasetReading[];
}

/** Each library's speed against exemplar's, from the datasets where both have a speed. */
export function relativeSpeeds(speeds: readonly DatasetReading[]): RelativeSpeed[] {
  const reference = new Map(
    speeds.filter(({ library }) => library === 'exemplar').map(({ dataset, value }) => [dataset, value])
  );
  const relative = speeds.flatMap((speed) => {
    const base = reference.get(speed.dataset);
    return base === undefined ? [] : [{ ...speed, value: speed.value / base }];
  });
  const byLibrary = Map.groupBy(relative, ({ library }) => library);
  return ordered(byLibrary.keys()).map((library) => typicalSpeed(library, byLibrary.get(library) ?? []));
}

/** A library's typical speed over its speeds on some datasets. */
export function typicalSpeed(library: string, speeds: readonly DatasetReading[]): RelativeSpeed {
  const ratio = Math.exp(sum(speeds.map(({ value }) => Math.log(value))) / speeds.length);
  return { library, ratio, partial: speeds.some(({ coverage }) => coverage !== 'all'), speeds };
}
