import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { anchor, blocks, folded, table, textTable } from '@exemplarjs/test-common';
import { claimsOf } from '../claims.ts';
import { REPORTS } from '../paths.ts';
import { type ProcessorResults, toFileName } from '../records.ts';
import { type Technology, categoryTitle } from '../technologies.ts';
import { type Difference, EXEMPLAR, type Row, STATUS_MEANINGS } from './differences.ts';
import {
  DIFFERENCE_SIGN,
  LEGEND,
  SIGNS,
  counts,
  excerpt,
  markCell,
  escapeCell,
  score,
  tally,
  total,
} from './markdown.ts';

/** Where the report's pages are written. */
export const PAGES = path.join(REPORTS, 'conformance');

/** A technology's suite as the report reads it: its definition, the processors that ran and every test's row. */
export interface SuiteTable {
  readonly technology: Technology;
  /** The processors that reported results, in column order. */
  readonly processors: readonly ProcessorResults[];
  readonly rows: readonly Row[];
}

/** The longest note written into a row as it is, without a block to open. */
const INLINE_NOTE_LENGTH = 90;

/** Column headings for the processors: each with its version. */
function processorHeadings(suite: SuiteTable): string[] {
  return suite.processors.map((each) => `${each.title} ${each.version}`);
}

/** One summary row: a heading, how many tests the rows hold, then each processor's score over them. */
function scoreRow(heading: string, suite: SuiteTable, rows: readonly Row[]): string[] {
  const tallies = suite.processors.map((each) => tally(rows.map((row) => row.cells.get(each.processor))));
  return [heading, String(Math.max(0, ...tallies.map((each) => total(each)))), ...tallies.map((each) => score(each))];
}

/** A summary table: one row for each key the rows are grouped by, then one for them all. */
function summary(
  suite: SuiteTable,
  rows: readonly Row[],
  keyHeading: string,
  keyOf: (row: Row) => string,
  link: (key: string) => string
): string {
  const groups = Map.groupBy(rows, keyOf);
  const scoreRows = [...groups].map(([key, keyRows]) => scoreRow(link(key), suite, keyRows));
  if (groups.size > 1) scoreRows.push(scoreRow('**All**', suite, rows));
  return table([keyHeading, 'Tests', ...processorHeadings(suite)], scoreRows);
}

/** What a note says of a difference: why, its status against the reference, and each output. */
function differenceLines(difference: Difference): string[] {
  const lines = [`<b>Outputs differ.</b> ${escapeCell(difference.explanation)}`];
  if (difference.status !== undefined) {
    const reason = difference.reason === undefined ? '' : `: ${escapeCell(difference.reason)}`;
    lines.push(`<b>Status: ${difference.status}</b> (${escapeCell(STATUS_MEANINGS[difference.status])})${reason}`);
  }
  for (const group of difference.groups) {
    const names = group.processors.map((each) => each.title).join(', ');
    const text = group.output.text === undefined ? '' : ` <code>${excerpt(group.output.text)}</code>`;
    lines.push(`<b>${escapeCell(names)}</b>: ${escapeCell(group.output.verdict)}${text}`);
  }
  return lines;
}

/** What a note says of the processors that did not pass: each one's reason, or one line when they share it. */
function reasonLines(suite: SuiteTable, row: Row): string[] {
  const nonPassing = suite.processors.flatMap(({ processor, title }) => {
    const record = row.cells.get(processor);
    return record === undefined || record.mark === 'pass' ? [] : [{ title, record }];
  });
  const reasons = new Set(nonPassing.map(({ record }) => record.expectedFailureReason ?? record.reason ?? ''));
  const [only = ''] = reasons;
  // One line when every processor that reported the test gives the same reason.
  if (reasons.size === 1 && nonPassing.length === row.cells.size) return only === '' ? [] : [excerpt(only)];
  return nonPassing.flatMap(({ title, record: { mark, needs, expectedFailureReason, reason } }) => {
    const shownReason = expectedFailureReason ?? reason;
    if (shownReason === undefined) return [];
    const needsPrefix = needs === undefined ? '' : `${escapeCell(needs)}. `;
    const expectedFailurePrefix = expectedFailureReason === undefined ? '' : 'expected failure: ';
    return [`<b>${escapeCell(title)}</b> ${SIGNS[mark]} ${needsPrefix}${expectedFailurePrefix}${excerpt(shownReason)}`];
  });
}

/** Why a test is disputed; undefined for one that is not. */
function disputeReason(row: Row): string | undefined {
  // A disputed test is disputed for every processor.
  const [record] = row.cells.values();
  return record?.mark === 'disputed' ? record.reason : undefined;
}

/** A row's note: nothing, a short line, or a block to open. */
function note(suite: SuiteTable, row: Row): string {
  const dispute = disputeReason(row);
  if (dispute !== undefined) return `<b>Disputed:</b> ${escapeCell(dispute)}`;
  const { difference } = row;
  const lines = [...(difference === undefined ? [] : differenceLines(difference)), ...reasonLines(suite, row)];
  if (lines.length === 0) return '';
  const [first = ''] = lines;
  if (difference === undefined && lines.length === 1 && first.length <= INLINE_NOTE_LENGTH) return first;
  const status = difference?.status === undefined ? '' : ` (${difference.status})`;
  const title = difference === undefined ? 'why' : `${DIFFERENCE_SIGN} outputs differ${status}`;
  return `<details><summary>${title}</summary>${lines.join('<br>')}</details>`;
}

/** The table of a group's tests: a mark for each processor, and a note. */
function testTable(suite: SuiteTable, rows: readonly Row[]): string {
  const testRows = rows.map((row) => [
    escapeCell(row.name),
    ...suite.processors.map((each) => {
      const record = row.cells.get(each.processor);
      return record === undefined ? '' : markCell(record);
    }),
    note(suite, row),
  ]);
  return textTable(['Test', ...suite.processors.map((each) => each.title), 'Notes'], testRows);
}

/** A section for each group of some tests: its heading, its scores and its tests. */
function groupSections(suite: SuiteTable, rows: readonly Row[], prefix: string): string[] {
  return [...Map.groupBy(rows, (row) => row.group)].flatMap(([group, groupRows]) => {
    const scores = suite.processors.map(
      (each) => `${each.title}: ${counts(tally(groupRows.map((row) => row.cells.get(each.processor))))}`
    );
    const differing = groupRows.filter((row) => row.difference !== undefined).length;
    const outputs = differing === 0 ? 'all outputs identical' : `${differing} with outputs that differ`;
    const disputed = groupRows.filter((row) => disputeReason(row) !== undefined).length;
    const disputedCount = disputed === 0 ? '' : `, and ${disputed} disputed`;
    return [
      `${prefix}${group}`,
      scores.join('<br>'),
      `${groupRows.length - disputed} tests, ${outputs}${disputedCount}.`,
      testTable(suite, groupRows),
    ];
  });
}

/** A test's category and group, as a cell shows them. */
function groupCell(technology: Technology, { category, group }: Row): string {
  return escapeCell(`${categoryTitle(technology, category)}: ${group}`);
}

/** The differences between exemplar and the reference, counted by status, with those to look into listed. */
function differenceSummary({ technology, processors, rows }: SuiteTable): string[] {
  const reference = processors.find((each) => each.processor === technology.reference);
  if (reference === undefined || !processors.some((each) => each.processor === EXEMPLAR)) return [];
  const compared = rows.filter((row) =>
    [EXEMPLAR, technology.reference].every((processor) => row.cells.get(processor)?.output !== undefined)
  );
  const byStatus = Map.groupBy(compared, (row) => row.difference?.status);
  const identical = byStatus.get(undefined)?.length ?? 0;
  const sections = [
    `## exemplar and ${reference.title}`,
    `Both gave an output for ${compared.length} tests: ${identical} identical, ${compared.length - identical} that differ.`,
  ];
  if (identical === compared.length) return sections;
  const statusRows = Object.entries(STATUS_MEANINGS).map(([status, meaning]) => [
    status,
    String(compared.filter((row) => row.difference?.status === status).length),
    meaning,
  ]);
  sections.push(textTable(['Status', 'Tests', 'Meaning'], statusRows));
  const triage = byStatus.get('triage');
  if (triage === undefined) return sections;
  const triageRows = triage.map((row) => [
    groupCell(technology, row),
    escapeCell(row.name),
    escapeCell(row.difference?.explanation ?? ''),
  ]);
  const differences = textTable([technology.groupHeading, 'Test', 'Difference'], triageRows);
  return [...sections, folded(`${triage.length} to look into`, differences)];
}

/** The tests that count for no processor, each with the reason it is disputed. */
function disputedSection({ technology, rows }: SuiteTable): string[] {
  const disputedRows = rows.flatMap((row) => {
    const reason = disputeReason(row);
    if (reason === undefined) return [];
    return [[groupCell(technology, row), `${SIGNS.disputed} ${escapeCell(row.name)}`, escapeCell(reason)]];
  });
  if (disputedRows.length === 0) return [];
  return [
    '## Disputed tests',
    'We believe these tests are invalid, so none counts towards any processor or the number of tests.',
    textTable([technology.groupHeading, 'Test', 'Reason'], disputedRows),
  ];
}

/** A list of names as a cell shows it. */
function joinNames(names: readonly string[]): string {
  return names.length === 0 ? '–' : names.map((name) => escapeCell(name)).join(', ');
}

/** What each processor is taken to support on the suite, which decides whether a failure counts as unsupported. */
function claimsSection(suite: SuiteTable): string[] {
  const claimRows = suite.processors.map((each) => {
    const claims = claimsOf(each.processor, suite.technology.id);
    const choices = Object.entries(claims.choices).map(
      ([name, values]) => `${name}: ${[...values].join(' / ') || 'none'}`
    );
    const unclaimed = Object.entries(claims.not).map(([feature, reason]) => `${feature} (${reason})`);
    return [
      escapeCell(each.title),
      joinNames([...claims.configurations, ...claims.features, ...choices]),
      joinNames(unclaimed),
      joinNames(claims.unconfirmed),
      escapeCell(claims.source),
    ];
  });
  return [
    '## Claimed features',
    `A failure counts as unsupported (${SIGNS.unsupported}) when the test declares a dependency its processor does not claim here. The last column but one lists the claims not yet checked against the vendor's documentation.`,
    textTable(['Processor', 'Claims', 'Does not claim', 'Unconfirmed', 'Source'], claimRows),
  ];
}

/** Where a category is: its own page when the technology has one, else its section of the technology's page at `file`. */
function categoryTarget(technology: Technology, category: string, file = ''): string {
  if (technology.paged) return `${technology.id}/${toFileName(category)}.md`;
  return `${file}${anchor(categoryTitle(technology, category))}`;
}

/** A summary by category, each linked to where it is from the page at `file`. */
function categorySummary(suite: SuiteTable, file = ''): string {
  const { technology, rows } = suite;
  const link = (category: string): string =>
    `[${escapeCell(categoryTitle(technology, category))}](${categoryTarget(technology, category, file)})`;
  return summary(suite, rows, 'Category', (row) => row.category, link);
}

/** A summary by test set, each linked to its section of the page at `file`. */
function groupSummary(suite: SuiteTable, rows: readonly Row[], file = ''): string {
  const link = (group: string): string => `[${escapeCell(group)}](${file}${anchor(group)})`;
  return summary(suite, rows, suite.technology.groupHeading, (row) => row.group, link);
}

/** The blocks every technology page starts with. */
function pageHeader(suite: SuiteTable, title: string, breadcrumb: string): string[] {
  const { technology } = suite;
  const headings = processorHeadings(suite).join(', ');
  return [`# ${title}`, breadcrumb, `${technology.suite}. Processors: ${headings}.`, LEGEND];
}

/** A category's page: its test sets' scores, then a section for each. */
function categoryPage(suite: SuiteTable, category: string, rows: readonly Row[]): string[] {
  const { id, title } = suite.technology;
  return [
    ...pageHeader(
      suite,
      `${title} conformance: ${categoryTitle(suite.technology, category)}`,
      `[Conformance](../index.md) › [${title}](../${id}.md)`
    ),
    groupSummary(suite, rows),
    ...groupSections(suite, rows, '## '),
  ];
}

/** A category's part of its technology's page: a section for each kind of test, or a summary that links to the category's own page. */
function categorySection(suite: SuiteTable, category: string, rows: readonly Row[]): string[] {
  const title = categoryTitle(suite.technology, category);
  if (suite.technology.paged) {
    const file = categoryTarget(suite.technology, category);
    return [`## [${title}](${file})`, groupSummary(suite, rows, file)];
  }
  return [`## ${title}`, ...groupSections(suite, rows, `### ${title}: `)];
}

/** A technology's page: its summary, how exemplar compares with the reference, then its categories. */
function technologyPage(suite: SuiteTable): string[] {
  const categories = Map.groupBy(suite.rows, (row) => row.category);
  return [
    ...pageHeader(suite, `${suite.technology.title} conformance`, '[Conformance](index.md)'),
    categorySummary(suite),
    ...claimsSection(suite),
    ...differenceSummary(suite),
    ...disputedSection(suite),
    ...[...categories].flatMap(([category, rows]) => categorySection(suite, category, rows)),
  ];
}

/** The landing page: each technology's summary, with a link to its page. */
function landingPage(suites: readonly SuiteTable[]): string[] {
  const sections = suites.flatMap((suite) => {
    const { technology, rows } = suite;
    const file = `${technology.id}.md`;
    const statuses = rows.map((row) => row.difference?.status).filter((status) => status !== undefined);
    const triage = statuses.filter((status) => status === 'triage').length;
    return [
      `## [${technology.title}](${file})`,
      `${technology.suite}.`,
      categorySummary(suite, file),
      `exemplar's output differs from the Java reference's on ${statuses.length} tests, ${triage} of them to look into. [Details](${file})`,
    ];
  });
  return [
    '# Conformance',
    'How exemplar and the processors beside it do on the W3C test suites. Each processor runs every test of the suites it takes part in, but for those a suite rules out for all of them, such as tests of another version of a language.',
    `Each cell gives the share of the tests a processor passed (${SIGNS.pass}), failed (${SIGNS.fail}), and failed while needing a feature it does not claim (${SIGNS.unsupported}) of the row's tests. A test that needs an unclaimed feature and passes all the same counts as passed. Each test set's section gives the counts. What each processor claims is listed on each suite's page, from \`claimed-features.json\`. A disputed test (${SIGNS.disputed}), one we believe is invalid, counts for no processor; each suite's page lists its own with the reasons.`,
    ...sections,
  ];
}

/** Writes a page below the report's folder. */
function writePage(file: string, sections: readonly string[]): void {
  const target = path.join(PAGES, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, `${blocks(...sections)}\n`);
}

/** Writes the report's pages afresh. */
export function writePages(suites: readonly SuiteTable[]): void {
  rmSync(PAGES, { recursive: true, force: true });
  writePage('index.md', landingPage(suites));
  for (const suite of suites) {
    const { technology, rows } = suite;
    writePage(`${technology.id}.md`, technologyPage(suite));
    if (!technology.paged) continue;
    for (const [category, categoryRows] of Map.groupBy(rows, (row) => row.category))
      writePage(categoryTarget(technology, category), categoryPage(suite, category, categoryRows));
  }
}
