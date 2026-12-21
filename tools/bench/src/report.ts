import { type SpawnSyncReturns, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BYTES_PER_GIB, readJson, sum, writeJson } from '@exemplarjs/test-common';
import { renderChart } from './charts.ts';
import type { Difference } from './correctness.ts';
import { type Dataset, inputBytes } from './datasets.ts';
import type { Summary } from './harness.ts';
import { PACKAGE, REPORTS } from './paths.ts';
import { datasetsPage } from './report/datasets-page.ts';
import { DATASETS_PAGE } from './report/markdown.ts';
import { methodPage } from './report/method-page.ts';
import { overviewPage } from './report/overview.ts';
import { FEATURE_PAGES, METHOD_PAGE, OVERVIEW_PAGE } from './report/pages.ts';
import { type Charts, featurePage } from './report/render.ts';

/** A dataset as the report describes it. */
export interface DatasetEntry extends Pick<Dataset, 'name' | 'title' | 'version' | 'license' | 'leftOut'> {
  readonly about?: readonly string[] | undefined;
  readonly documents: number;
  readonly bytes: number;
}

/** Everything one benchmark run measured, with what it ran on. */
export interface BenchReport {
  readonly machine: string;
  readonly runtime: string;
  readonly commit: string;
  readonly date: string;
  /** The untimed passes every library made before each timed one; none in older reports, which made one. */
  readonly warmups?: number;
  readonly datasets: readonly DatasetEntry[];
  readonly differences: Readonly<Record<string, readonly Difference[]>>;
  readonly summaries: readonly Summary[];
}

/** The model Node gives a CPU it cannot match to /proc/cpuinfo, as in a container with renumbered processors. */
const UNKNOWN_MODEL = 'unknown';
/** The report's name for a CPU whose model neither Node nor /proc/cpuinfo gives. */
const UNKNOWN_CPU = 'unknown CPU';
/** The first processor's model line in /proc/cpuinfo. */
const CPUINFO_MODEL = /^model name[\t ]*: ([^\n]+)/m;

/** The CPU's model name, read from /proc/cpuinfo on Linux when Node cannot give it. */
function cpuModel(cpus: readonly os.CpuInfo[]): string {
  const fromNode = cpus[0]?.model;
  if (fromNode !== undefined && fromNode !== UNKNOWN_MODEL) return fromNode;
  const fromCpuinfo =
    os.platform() === 'linux' ? CPUINFO_MODEL.exec(readFileSync('/proc/cpuinfo', 'utf8'))?.[1] : undefined;
  return fromCpuinfo?.trim() ?? UNKNOWN_CPU;
}

/** Describes the machine, the runtime, the commit and the day of the run. */
export function environment(): Pick<BenchReport, 'machine' | 'runtime' | 'commit' | 'date'> {
  const cpus = os.cpus();
  return {
    machine: `${cpuModel(cpus)}, ${cpus.length} cores, ${Math.round(os.totalmem() / BYTES_PER_GIB)} GB, ${os.platform()} ${os.arch()}`,
    runtime: `Node ${process.versions.node}, V8 ${process.versions.v8}`,
    // A copy without history, such as the one `bench:remote` runs, is told which commit it is.
    commit: process.env['EXEMPLAR_COMMIT'] ?? exemplarCommit(),
    date: new Date().toISOString().slice(0, 'YYYY-MM-DD'.length),
  };
}

/** The exemplar under test: the commit of the checkout it is linked from, noting uncommitted changes, or its version in a copy without history. */
export function exemplarCommit(): string {
  const installed = realpathSync(path.join(PACKAGE, 'node_modules', '@exemplarjs', 'xml'));
  const git = (...args: string[]): SpawnSyncReturns<string> =>
    spawnSync('/usr/bin/git', args, { cwd: installed, encoding: 'utf8' });
  const commit = git('rev-parse', 'HEAD');
  if (commit.status !== 0) {
    const { version } = readJson<{ version: string }>(installed, 'package.json');
    return `unknown (version ${version})`;
  }
  return commit.stdout.trim() + (git('status', '--porcelain').stdout === '' ? '' : ' with uncommitted changes');
}

/** Describes a dataset for the report. */
export function datasetEntry(dataset: Dataset): DatasetEntry {
  const { name, title, about, version, license, documents, leftOut } = dataset;
  const bytes = sum(documents.map((file) => inputBytes(dataset, file)));
  return { name, title, about, version, license, documents: documents.length, bytes, leftOut };
}

/** Writes the report's pages and their charts from a run's measurements, replacing any earlier pages and charts. */
export async function writeReportPages(report: BenchReport): Promise<void> {
  const chartDirectory = path.join(REPORTS, 'charts');
  rmSync(chartDirectory, { recursive: true, force: true });
  mkdirSync(chartDirectory, { recursive: true });
  const charts: Charts = new Map();
  const pages = {
    ...Object.fromEntries(FEATURE_PAGES.map((page) => [page.file, featurePage(report, page, charts)])),
    [OVERVIEW_PAGE]: overviewPage(report, charts),
    [DATASETS_PAGE]: datasetsPage(report),
    [METHOD_PAGE]: methodPage(report),
  };
  for (const [file, text] of Object.entries(pages)) writeFileSync(path.join(REPORTS, file), `${text}\n`);
  await Promise.all(
    Array.from(charts, async ([file, chart]) =>
      writeFileSync(path.join(chartDirectory, file), await renderChart(chart))
    )
  );
}

/** Writes a run's measurements to `reports/bench.json`, then the report's pages and charts from them. */
export async function writeBenchReports(report: BenchReport): Promise<void> {
  writeJson(path.join(REPORTS, 'bench.json'), report);
  await writeReportPages(report);
}
