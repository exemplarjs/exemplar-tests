import { AXIS_QUERIES } from '@exemplarjs/adapters';
import { blocks, folded, table, textTable } from '@exemplarjs/test-common';
import { type DatasetSpec, specOf } from '../datasets.ts';
import type { BenchReport } from '../report.ts';
import { bullets, code, datasetLink } from './markdown.ts';
import { isExemplar, librariesIn, libraryTitle, resultsOf } from './measures.ts';

/** What each stylesheet the XSLT tests run does, by its file name in `stylesheets/` or its path in the dataset that fetches it. */
const STYLESHEET_DESCRIPTIONS: Readonly<Record<string, string>> = {
  'docbook5.xsl':
    'DocBook 5 to HTML: a table of contents, numbered sections, figures, tables and examples, and cross-references that read the number of their target.',
  'rowset.xsl':
    'A database rowset of newspaper advertisements as an HTML report: a summary for each day and salesperson, then every page with the advertisements placed on it.',
  'xmark.xsl':
    'The XMark auction site as an HTML catalogue: items, people and auctions, numbered and joined to one another through keys.',
  'html/docbook.xsl':
    'DocBook to one HTML page, by the stylesheets most DocBook publishing has used: XSLT 1.0, many small named templates, and text for each language read from files as it runs.',
  'plugins/org.dita.html5/xsl/dita2html5.xsl':
    "A DITA topic to an HTML5 page, by DITA-OT's own stylesheets: XSLT 3.0, templates that match on DITA's class attributes, modules imported by `plugin:` URIs through a catalog, and strings for each language read as it runs.",
};

/** A stylesheet's name in the table: a link to one in `stylesheets/`, or its path and the dataset that fetches it. */
function stylesheetName(stylesheet: NonNullable<DatasetSpec['stylesheet']>): string {
  if (typeof stylesheet === 'string') return `[${stylesheet}](../stylesheets/${stylesheet})`;
  return `${code(stylesheet.path)} of the ${specOf(stylesheet.dataset)?.title ?? stylesheet.dataset}`;
}

/** The stylesheet each dataset's XSLT tests run, with what it does. */
export function stylesheetsTable(report: BenchReport): string {
  const transformed = new Set(
    report.summaries.filter((summary) => summary.workload.startsWith('xslt')).map((summary) => summary.dataset)
  );
  const rows = report.datasets
    .filter((dataset) => transformed.has(dataset.name))
    .flatMap((dataset) => {
      const stylesheet = specOf(dataset.name)?.stylesheet;
      if (stylesheet === undefined) return [];
      const file = typeof stylesheet === 'string' ? stylesheet : stylesheet.path;
      return [[datasetLink(dataset), stylesheetName(stylesheet), STYLESHEET_DESCRIPTIONS[file] ?? '']];
    });
  if (rows.length === 0) return '';
  return blocks(
    '## The stylesheets',
    "The DocBook datasets run the DocBook project's own stylesheets, and the Oxygen user guide DITA-OT's. The others each have a stylesheet written for these tests in the way a publishing system would use XSLT: keys, accumulators, numbering and cross-references.",
    textTable(['Dataset', 'Stylesheet', 'What it does'], rows)
  );
}

/** Each library's time for every query of the tree walks, against exemplar's. */
export function axesTable(report: BenchReport): string {
  const timed = resultsOf(report, 'axes').filter((summary) => summary.queryMs !== undefined);
  const times = librariesIn(timed).map((library) => ({
    library,
    ms: timed.find((summary) => summary.library === library)?.queryMs ?? [],
  }));
  const reference = times.find(({ library }) => library === 'exemplar')?.ms;
  if (reference === undefined) return '';
  const headings = ['Axis', 'Query', ...times.map(({ library }) => libraryTitle(library))];
  const rows = AXIS_QUERIES.map(([axis, query], index) => [
    axis,
    code(query),
    ...times.map(({ library, ms }) => queryCell(ms[index], reference[index], library)),
  ]);
  const comparisons = times
    .filter(({ library }) => !isExemplar(library))
    .map(({ library, ms }) => {
      const walks = Math.min(ms.length, reference.length);
      const faster = ms.filter((each, index) => each > (reference[index] ?? Infinity)).length;
      return `exemplar is faster than ${libraryTitle(library)} on ${faster} of the ${walks} walks.`;
    });
  return blocks(
    '### Each walk, one by one',
    bullets(comparisons),
    folded(
      `The ${AXIS_QUERIES.length} queries, with each library's best time`,
      "Each query's best time over the rounds, in ms; in brackets, how many times exemplar's time it is.",
      table(headings, rows, (_, column) => column > 1)
    )
  );
}

/** One library's time for one query, with how many times exemplar's it is. */
function queryCell(ms: number | undefined, base: number | undefined, library: string): string {
  if (ms === undefined) return 'n/a';
  return library === 'exemplar' || base === undefined ? ms.toFixed(1) : `${ms.toFixed(1)} (${(ms / base).toFixed(1)}×)`;
}
