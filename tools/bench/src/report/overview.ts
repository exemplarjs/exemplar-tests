import { PERCENT, anchor, blocks, table } from '@exemplarjs/test-common';
import type { Bar, BarChart } from '../charts.ts';
import { SYNTHETIC_PREFIX } from '../datasets.ts';
import type { BenchReport } from '../report.ts';
import { DATASETS_PAGE, bullets } from './markdown.ts';
import {
  type DatasetReading,
  isExemplar,
  libraryTitle,
  readingOf,
  type RelativeSpeed,
  relativeSpeeds,
  resultsOf,
  typicalSpeed,
} from './measures.ts';
import { FEATURE_PAGES, type FeaturePage, METHOD_PAGE, OVERVIEW_PAGE, type Test } from './pages.ts';
import { type Charts, figure, header } from './render.ts';

/** A test that compares speeds, with the page it is on and each library's speed against exemplar's. */
interface SpeedComparison {
  readonly test: Test;
  readonly page: FeaturePage;
  readonly speeds: readonly RelativeSpeed[];
}

/** Each library's speed in a test on the datasets it read in full or nearly, or its compiling rate. */
function speedsOf(report: BenchReport, test: Test): DatasetReading[] {
  return (
    resultsOf(report, test.workload)
      // The synthetic series is one generator's document at two sizes, there to show how speed scales, not to count twice.
      .filter(({ dataset }) => !dataset.startsWith(SYNTHETIC_PREFIX))
      .map((summary) => ({ library: summary.library, dataset: summary.dataset, ...readingOf(test, summary) }))
      .filter(({ value, coverage }) => value > 0 && coverage !== 'half')
  );
}

/** Every speed test with results, each library's typical speed set against exemplar's. */
function speedComparisons(report: BenchReport): SpeedComparison[] {
  return FEATURE_PAGES.flatMap((page) =>
    page.tests
      .filter((test) => test.unit !== 'memory')
      .map((test) => ({ test, page, speeds: relativeSpeeds(speedsOf(report, test)) }))
      .filter(({ speeds }) => speeds.length > 1)
  );
}

/** The mark after a speed that counts datasets read only in part. */
function partialMark({ partial }: RelativeSpeed): string {
  return partial ? ' ‡' : '';
}

/** The overview chart: a panel per test, a bar per library at its speed as a share of exemplar's. */
function overviewChart(tests: readonly SpeedComparison[]): BarChart {
  return {
    title: 'Speed compared with exemplar',
    subtitle: [
      "Each library's speed as a percentage of exemplar's, typical over the datasets it read in full: 50% is half as fast.",
      '‡ and orange: some of those datasets were read only 95–99% correctly.',
    ],
    bars: tests.flatMap(({ test, speeds }) =>
      speeds.map((relative): Bar => ({
        dataset: test.shortTitle,
        library: relative.library,
        value: PERCENT * relative.ratio,
        label: `${Math.round(PERCENT * relative.ratio)}%${partialMark(relative)}`,
        coverage: relative.partial ? 'most' : 'all',
      }))
    ),
  };
}

/**
 * The fastest library in a test besides exemplar and its variants, judged over the datasets every one of them read,
 * so that no library ranks higher for having been compared on fewer or easier datasets.
 */
function fastestOther(speeds: readonly RelativeSpeed[]): RelativeSpeed | undefined {
  const others = speeds.filter(({ library }) => !isExemplar(library));
  const isReadByAll = ({ dataset }: DatasetReading): boolean =>
    others.every((other) => other.speeds.some((speed) => speed.dataset === dataset));
  const judged = others[0]?.speeds.some(isReadByAll)
    ? others.map((other) => typicalSpeed(other.library, other.speeds.filter(isReadByAll)))
    : others;
  return judged.toSorted((a, b) => b.ratio - a.ratio)[0];
}

/** How exemplar's speed compares with another library's, in words. */
function describeComparison(other: RelativeSpeed): string {
  const words = other.ratio <= 1 ? `${(1 / other.ratio).toFixed(1)}× as fast` : `${other.ratio.toFixed(1)}× slower`;
  return `${words}${partialMark(other)}`;
}

/** The overview's table: for each test, the fastest library besides exemplar and how exemplar compares with it. */
function overviewTable(tests: readonly SpeedComparison[]): string {
  const rows = tests.map(({ test, page, speeds }) => {
    const fastest = fastestOther(speeds);
    const link = `[${test.shortTitle}](${page.file}${anchor(test.title)})`;
    return fastest === undefined
      ? [link, '–', '–', '–']
      : [link, libraryTitle(fastest.library), describeComparison(fastest), String(fastest.speeds.length)];
  });
  return table(
    ['Test', 'Fastest other library', 'exemplar against it', 'Datasets compared'],
    rows,
    (_, column) => column > 1
  );
}

/** The landing page: what the benchmarks are, where each part of the report is, and the headline comparison. */
export function overviewPage(report: BenchReport, charts: Charts): string {
  const tests = speedComparisons(report);
  return blocks(
    header(report, OVERVIEW_PAGE, 'Benchmarks'),
    'These benchmarks compare exemplar with other XML libraries for JavaScript, and with Saxon for XPath and XSLT, on real documents. Each library is timed only on the documents it reads correctly, so no library looks fast by skipping work.',
    '## What is in the report',
    bullets([
      ...FEATURE_PAGES.map((page) => `**[${page.title}](${page.file})**: ${page.summary}`),
      `**[Datasets](${DATASETS_PAGE})**: the documents every test reads, and what each stands for.`,
      `**[How we measure](${METHOD_PAGE})**: how to read the numbers, the rules every test follows, and how strictly each parser follows XML.`,
    ]),
    '## At a glance',
    "Each library's typical speed as a percentage of exemplar's: the geometric mean over the datasets both read in full, or 95% or more where marked ‡, leaving out the synthetic documents, which show how speed scales. 50% means half as fast as exemplar, 200% twice as fast. The table names the fastest library besides exemplar in each test, judged over the datasets every other library read, and how exemplar compares with it there.",
    overviewTable(tests),
    figure(charts, 'overview.svg', overviewChart(tests))
  );
}
