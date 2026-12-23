import { BYTES_PER_MB, blocks, folded, table, textTable } from '@exemplarjs/test-common';
import type { Bar, BarChart } from '../charts.ts';
import type { Summary } from '../harness.ts';
import type { BenchReport, DatasetEntry } from '../report.ts';
import { DATASETS_PAGE, bullets, count, datasetLink, percent } from './markdown.ts';
import { librariesIn, libraryTitle, correctShare, readingOf, resultsOf } from './measures.ts';
import {
  FEATURE_PAGES,
  type FeaturePage,
  METHOD_PAGE,
  OVERVIEW_PAGE,
  type Test,
  chartFile,
  chartSubtitle,
} from './pages.ts';

/** The charts of the pages written so far, by file name in `reports/charts`. */
export type Charts = Map<string, BarChart>;

/** How the charts' subtitles explain the colors. */
const CHART_LEGEND = 'Read correctly: all in gray, 95% or more in orange ‡, 50–95% in red ‡. exemplar is in blue.';

/** The pages in the order every page's links list them, with their link text. */
const NAVIGATION: readonly (readonly [string, string])[] = [
  [OVERVIEW_PAGE, 'Overview'],
  ...FEATURE_PAGES.map((page) => [page.file, page.title] as const),
  [DATASETS_PAGE, 'Datasets'],
  [METHOD_PAGE, 'How we measure'],
];

/** The rounds a report's numbers are the best of. */
export function roundsOf(report: BenchReport): number {
  return report.summaries[0]?.rounds.length ?? 0;
}

/** The warm-up passes a report from before the count was recorded made. */
const UNRECORDED_WARMUPS = 1;

/** The warm-up passes before each timed one, as a phrase. */
export function warmupPhrase(report: BenchReport): string {
  const warmups = report.warmups ?? UNRECORDED_WARMUPS;
  return warmups === 1 ? 'one warm-up pass' : `${warmups} warm-up passes`;
}

/** A page's title, its links to the other pages, and when and where the numbers were measured. */
export function header(report: BenchReport, file: string, title: string): string {
  const links = NAVIGATION.map(([target, text]) => (target === file ? `**${text}**` : `[${text}](${target})`));
  const commit = report.commit.replace(/^(\w{7})\w*/, '$1');
  return blocks(
    `# ${title}`,
    links.join(' · '),
    `Measured on ${report.date} on ${report.machine}, with ${report.runtime}. exemplar at commit ${commit}. Each number is the best of ${roundsOf(report)} rounds.`
  );
}

/** A dataset's size in MB. */
export function megabytes(bytes: number): string {
  return (bytes / BYTES_PER_MB).toFixed(1);
}

/** How a test shows one result, in its table and at the tip of its bar. */
function cell(test: Test, summary: Summary | undefined, dataset: DatasetEntry): string {
  if (summary === undefined) return '–';
  const { value, coverage } = readingOf(test, summary);
  if (coverage === 'failed' || (value === 0 && test.unit === 'compile-rate')) return 'FAILED';
  if (value === 0) return '–';
  // A stylesheet takes far longer to compile than an expression, so its rate keeps a decimal.
  if (test.unit === 'compile-rate') return value.toFixed(test.workload === 'xslt-compile' ? 1 : 0);
  const mark = coverage === 'all' ? '' : ' ‡';
  if (test.unit !== 'memory') return `${value.toFixed(1)}${mark}`;
  const multiple = value / (dataset.bytes / BYTES_PER_MB);
  return `${value.toFixed(0)} (${multiple.toFixed(1)}×)${mark}`;
}

/** A test's results as a table: a row per dataset, a column per library. */
function resultsTable(report: BenchReport, test: Test, results: readonly Summary[]): string {
  const libraries = librariesIn(results);
  const rows = report.datasets.flatMap((dataset) => {
    const ofDataset = results.filter((summary) => summary.dataset === dataset.name);
    if (ofDataset.length === 0) return [];
    const find = (library: string): Summary | undefined => ofDataset.find((summary) => summary.library === library);
    return [[datasetLink(dataset), ...libraries.map((library) => cell(test, find(library), dataset))]];
  });
  return table(['Dataset', ...libraries.map((library) => libraryTitle(library))], rows);
}

/** A test's chart: a panel per dataset, a bar per library. */
function testChart(report: BenchReport, test: Test, results: readonly Summary[]): BarChart {
  const bars = report.datasets.flatMap((dataset) =>
    results
      .filter((summary) => summary.dataset === dataset.name)
      .map((summary): Bar => ({
        dataset: dataset.title,
        library: summary.library,
        ...readingOf(test, summary),
        label: cell(test, summary, dataset),
      }))
  );
  return { title: test.title, subtitle: [chartSubtitle(test), CHART_LEGEND], bars };
}

/** The image of a chart that has bars, which is added to the charts to draw. */
export function figure(charts: Charts, file: string, chart: BarChart): string {
  if (chart.bars.length === 0) return '';
  charts.set(file, chart);
  return `![${chart.title}](charts/${file})`;
}

/** One test's section: what it does, its chart and its table. */
function testSection(report: BenchReport, test: Test, charts: Charts): string {
  const results = resultsOf(report, test.workload);
  if (results.length === 0) return '';
  const chart = testChart(report, test, results);
  return blocks(
    `## ${test.title}`,
    test.about,
    figure(charts, chartFile(test), chart),
    resultsTable(report, test, results)
  );
}

/** The libraries a page compares: what each is, and the version timed. */
function librariesTable(report: BenchReport, page: FeaturePage): string {
  const results = page.tests.flatMap((test) => resultsOf(report, test.workload));
  const rows = librariesIn(results).map((library) => [
    libraryTitle(library),
    results.find((summary) => summary.library === library)?.version ?? '',
    page.libraries[library] ?? '',
  ]);
  return blocks('## The libraries', textTable(['Library', 'Version', 'What is timed'], rows));
}

/** A short key to the marks in the tables, for each results page. */
const LEGEND =
  '‡ marks a library that read only part of a dataset correctly, and FAILED one that read less than half of it; – marks a test a library does not offer. [How we measure](method.md#reading-the-numbers) explains them.';

/** The raw measurements of a page's tests, folded away, for checking. */
function rawMeasurements(report: BenchReport, page: FeaturePage): string {
  const workloads = [...new Set(page.tests.map((test) => test.workload))];
  const sections = workloads.flatMap((workload) => {
    const results = resultsOf(report, workload);
    if (results.length === 0) return [];
    const rows = report.datasets.flatMap((dataset) =>
      librariesIn(results).flatMap((library) =>
        results
          .filter((summary) => summary.dataset === dataset.name && summary.library === library)
          .map((summary) => rawRow(dataset, summary))
      )
    );
    return [`**\`${workload}\`**`, table(RAW_HEADINGS, rows, (_, column) => column > 1)];
  });
  if (sections.length === 0) return '';
  return blocks(
    '## Raw measurements',
    folded(
      'Times over every document, with errors and the spread between rounds',
      'Times here cover every document the test reads, including those a library threw on or read wrongly. Noise is the difference between the slowest and fastest round, as a share of the fastest.',
      ...sections
    )
  );
}

/** The headings of a raw measurements table. */
const RAW_HEADINGS = ['Dataset', 'Library', 'Best ms', 'Median ms', 'Noise', 'Read correctly', 'Threw on'];

/** One library's raw measurements on one dataset. */
function rawRow(dataset: DatasetEntry, summary: Summary): string[] {
  return [
    dataset.title,
    libraryTitle(summary.library),
    summary.bestMs.toFixed(0),
    summary.medianMs.toFixed(0),
    percent(summary.noise, 1),
    percent(summary.fair && correctShare(summary.fair)),
    `${count(summary.errors)} of ${count(summary.documents)}`,
  ];
}

/** A page for one kind of library. */
export function featurePage(report: BenchReport, page: FeaturePage, charts: Charts): string {
  return blocks(
    header(report, page.file, page.title),
    page.intro,
    LEGEND,
    librariesTable(report, page),
    page.before?.(report) ?? '',
    ...page.tests.map((test) => testSection(report, test, charts)),
    page.after?.(report) ?? '',
    '## How these tests work',
    bullets([
      ...page.method,
      'The rules every test follows are in [How we measure](method.md#the-rules-every-test-follows).',
    ]),
    rawMeasurements(report, page)
  );
}
