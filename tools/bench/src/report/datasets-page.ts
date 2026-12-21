import type { Workload } from '@exemplarjs/adapters';
import { anchor, blocks, folded, table } from '@exemplarjs/test-common';
import { specOf } from '../datasets.ts';
import type { BenchReport, DatasetEntry } from '../report.ts';
import { DATASETS_PAGE, bullets, code, count, percent } from './markdown.ts';
import { librariesIn, libraryTitle, correctShare } from './measures.ts';
import { FEATURE_PAGES } from './pages.ts';
import { header, megabytes } from './render.ts';

/** The workloads whose output check says best how much of a dataset a library reads, most telling first. */
const CORRECTNESS_WORKLOADS: readonly Workload[] = [
  'read',
  'tree',
  'xdm',
  'stream',
  'small',
  'dtd',
  'xpath',
  'xslt-html',
];

/** The pages whose tests ran on a dataset, as links. */
function pagesUsing(report: BenchReport, dataset: DatasetEntry): string {
  const workloads = new Set(
    report.summaries.filter((summary) => summary.dataset === dataset.name).map((summary) => summary.workload)
  );
  return FEATURE_PAGES.filter((page) => page.tests.some((test) => workloads.has(test.workload)))
    .map((page) => `[${page.title}](${page.file})`)
    .join(', ');
}

/** What a dataset stands for, in a sentence. */
function summaryOf(dataset: DatasetEntry): string {
  return specOf(dataset.name)?.summary ?? '';
}

/** A note when exemplar rejected documents that Xerces accepted in preparation, which then count for no library. */
function exemplarRejectionNote(report: BenchReport, dataset: DatasetEntry): string {
  const accepted = report.differences[dataset.name]?.find((difference) => difference.library === 'exemplar')?.documents;
  if (accepted === undefined || accepted === dataset.documents) return '';
  return `exemplar rejects ${count(dataset.documents - accepted)} of these documents, though Xerces accepted them in preparation. They count for no library.`;
}

/** How much of a dataset each library read correctly, with what it threw on and read wrongly. */
function correctnessTable(report: BenchReport, dataset: DatasetEntry): string {
  const results = report.summaries.filter((summary) => summary.dataset === dataset.name);
  const differences = report.differences[dataset.name] ?? [];
  if (differences.length === 0) return 'Output is not checked on this dataset.';
  const rows = librariesIn(results).map((library) => {
    const own = results.filter((summary) => summary.library === library && summary.fair !== undefined);
    const judged = CORRECTNESS_WORKLOADS.flatMap((workload) =>
      own.filter((summary) => summary.workload === workload)
    )[0];
    const difference = differences.find((entry) => entry.library === library);
    return [
      libraryTitle(library),
      percent(judged?.fair && correctShare(judged.fair)),
      count(judged?.errors),
      count(difference?.wrong),
    ];
  });
  const firsts = differences.flatMap((difference) => {
    if (!difference.first) return [];
    const { document, detail } = difference.first;
    const how = detail === 'rejected' ? 'rejects it' : code(detail);
    return [`${libraryTitle(difference.library)} first differs in ${code(document)}: ${how}`];
  });
  return blocks(
    '**How much each library read correctly**, by size, with the documents it threw on and those it read with wrong output:',
    table(['Library', 'Read correctly', 'Threw on', 'Wrong output'], rows),
    firsts.length === 0 ? '' : folded("Where each library's output first differs from exemplar's", bullets(firsts))
  );
}

/** One dataset's section: what it is, its facts, and how well each library read it. */
function datasetSection(report: BenchReport, dataset: DatasetEntry): string {
  const { title, documents, bytes, leftOut, version, license } = dataset;
  return blocks(
    `## ${title}`,
    summaryOf(dataset),
    bullets(specOf(dataset.name)?.about ?? dataset.about ?? []),
    table(
      ['Documents', 'Size', 'Left out in preparation', 'Version', 'License'],
      [[count(documents), `${megabytes(bytes)} MB`, count(leftOut), version, license]],
      (heading) => heading !== 'Version' && heading !== 'License'
    ),
    `Used on: ${pagesUsing(report, dataset)}.`,
    exemplarRejectionNote(report, dataset),
    correctnessTable(report, dataset)
  );
}

/** The datasets page: how datasets are prepared, a table of them all, then a section for each. */
export function datasetsPage(report: BenchReport): string {
  return blocks(
    header(report, DATASETS_PAGE, 'Datasets'),
    'Every test reads one or more of these datasets. Most are real documents published under open licenses: technical documentation, a book and database exports. XMark is the standard XML benchmark, and the synthetic documents check that speed holds up as documents grow.',
    '## How datasets are prepared',
    "Every file of a dataset is pinned by its hash, or built from files that are. The JDK's Xerces parser then reads every document the way the benchmarks do. Only the documents it accepts, and reads as exemplar does, are used. The others are counted as left out in preparation.",
    '## The datasets',
    table(
      ['Dataset', 'What it is', 'Documents', 'MB', 'Used on'],
      report.datasets.map((dataset) => [
        `[${dataset.title}](${anchor(dataset.title)})`,
        summaryOf(dataset),
        count(dataset.documents),
        megabytes(dataset.bytes),
        pagesUsing(report, dataset),
      ]),
      (heading) => heading === 'Documents' || heading === 'MB'
    ),
    ...report.datasets.map((dataset) => datasetSection(report, dataset))
  );
}
