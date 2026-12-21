/** The benchmark harness: workloads, datasets, interleaved rounds and reports. */
import { parseArgs } from 'node:util';
import { WORKLOADS, type Workload, XSLT_WORKLOADS } from '@exemplarjs/adapters';
import { commandArguments } from '@exemplarjs/test-common';
import { type Difference, checkLibraries } from './correctness.ts';
import { type Dataset, datasetNames, ensureDataset } from './datasets.ts';
import { DEFAULT_ROUNDS, type Summary, type Timing, measureLibraries } from './harness.ts';
import { LIBRARIES, getAdapter } from './libraries.ts';
import { type DatasetEntry, datasetEntry, environment, writeBenchReports } from './report.ts';
import { DEFAULT_WARMUPS, isSmall } from './worker.ts';

/** The opt-in workloads, which run only on the datasets that name them. */
const OPT_IN_WORKLOADS: ReadonlySet<Workload> = new Set(['dtd', 'compile', 'axes']);

/** Whether a dataset runs a workload: one of its own or the default ones, or an XSLT workload when it has a stylesheet. */
function runsWorkload(dataset: Dataset, workload: Workload): boolean {
  if (XSLT_WORKLOADS.has(workload)) return dataset.xslt !== undefined;
  return dataset.workloads?.includes(workload) ?? !OPT_IN_WORKLOADS.has(workload);
}

/** Runs the workloads on one dataset after checking each library's output, and returns the summaries. */
async function runDataset(
  dataset: Dataset,
  libraries: readonly string[],
  workloads: readonly Workload[],
  timing: Timing
): Promise<{ summaries: Summary[]; differences: readonly Difference[] }> {
  const workloadsToRun = workloads.filter((workload) => runsWorkload(dataset, workload));
  if (workloadsToRun.length === 0) console.log(`${dataset.name}: runs none of ${workloads.join(', ')}`);
  // A dataset with workloads of its own is compared only in the libraries that have one of them.
  const compared = libraries.filter(
    (name) =>
      dataset.workloads === undefined ||
      workloadsToRun.some((workload) => getAdapter(name).workloads.includes(workload))
  );
  // A library that reads as another is judged by that one's output.
  const judged = [...new Set(compared.map((name) => getAdapter(name).parsesAs ?? name))];
  const inMemory = workloadsToRun.some((workload) => workload !== 'stream');
  const correctness = inMemory ? await checkLibraries(judged, dataset) : undefined;
  const summaries: Summary[] = [];
  for (const workload of workloadsToRun) {
    if (workload === 'small' && !dataset.documents.some((file) => isSmall(file))) continue;
    const librariesWithWorkload = libraries.filter((name) => getAdapter(name).workloads.includes(workload));
    if (librariesWithWorkload.length === 0) continue;
    console.log(`${dataset.name} ${workload}: ${librariesWithWorkload.join(', ')}`);
    // eslint-disable-next-line no-await-in-loop -- each measurement is timed alone
    summaries.push(...(await measureLibraries(librariesWithWorkload, workload, dataset, timing, correctness)));
  }
  return { summaries, differences: correctness?.differences ?? [] };
}

/** Runs datasets and workloads for the libraries, then writes the reports. */
async function run(
  names: readonly string[],
  libraries: readonly string[],
  workloads: readonly Workload[],
  timing: Timing
): Promise<void> {
  const runEnvironment = environment();
  const datasets: DatasetEntry[] = [];
  const differences: Record<string, readonly Difference[]> = {};
  const summaries: Summary[] = [];
  for (const name of names) {
    // eslint-disable-next-line no-await-in-loop -- datasets are fetched and timed one at a time
    const dataset = await ensureDataset(name);
    if (dataset.documents.length === 0) continue;
    // eslint-disable-next-line no-await-in-loop -- each measurement is timed alone
    const results = await runDataset(dataset, libraries, workloads, timing);
    datasets.push(datasetEntry(dataset));
    differences[name] = results.differences;
    summaries.push(...results.summaries);
  }
  await writeBenchReports({ ...runEnvironment, warmups: timing.warmups, datasets, differences, summaries });
  for (const summary of summaries) {
    console.log(
      `${summary.dataset} ${summary.workload} ${summary.library}: best ${summary.bestMs.toFixed(0)} ms, ${summary.errors} errors`
    );
  }
}

/** Runs the command line's arguments: a quick or full run, a run of what is named, or fetching or pinning datasets. */
export async function main(args: readonly string[]): Promise<void> {
  const { positionals, values } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: {
      datasets: { type: 'string' },
      workloads: { type: 'string' },
      libraries: { type: 'string' },
      rounds: { type: 'string', default: `${DEFAULT_ROUNDS}` },
      warmups: { type: 'string', default: `${DEFAULT_WARMUPS}` },
    },
  });
  const [command = 'quick', ...rest] = positionals;
  const named = values.datasets?.split(',');
  const libraries = values.libraries?.split(',') ?? Object.keys(LIBRARIES);
  const timing: Timing = { rounds: Number(values.rounds), warmups: Number(values.warmups) };
  if (!Number.isInteger(timing.warmups) || timing.warmups < 0) {
    throw new Error(`--warmups takes a whole number from 0, not ${values.warmups}`);
  }
  if (command === 'quick') {
    // Datasets read in full that run long enough to time.
    await run(named ?? ['openstack-manuals', 'xmark'], libraries, ['read'], timing);
  } else if (command === 'full') {
    await run(datasetNames(), libraries, WORKLOADS, timing);
  } else if (command === 'run') {
    await run(named ?? [], libraries, (values.workloads?.split(',') ?? ['read']) as Workload[], timing);
  } else if (command === 'fetch' || command === 'pin') {
    for (const name of rest) {
      // eslint-disable-next-line no-await-in-loop -- one download at a time, sparing the servers
      const dataset = await ensureDataset(name, command === 'pin');
      console.log(
        `${name}: ${dataset.documents.length} documents in ${dataset.directory}, ${dataset.leftOut} left out`
      );
    }
  } else {
    throw new Error(`Unknown command ${command}; use quick, full, run, fetch or pin`);
  }
}

if (import.meta.main) await main(commandArguments());
