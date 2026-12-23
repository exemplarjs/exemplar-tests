import { PERCENT, ROOT } from '@exemplarjs/test-common';
import type { Mark, TestRecord } from '../records.ts';

/** The sign a table cell shows for each mark. */
export const SIGNS: Readonly<Record<Mark, string>> = {
  pass: '✅',
  fail: '❌',
  unsupported: '⚪',
  'not-applicable': '➖',
  'not-run': '⏭️',
  disputed: '⚠️',
};

/** The sign in the notes of a test whose processors gave different outputs. */
export const DIFFERENCE_SIGN = '≠';

/** What the signs mean, for the top of a page. */
export const LEGEND = [
  `${SIGNS.pass} passed`,
  `${SIGNS.fail} failed`,
  `${SIGNS.unsupported} failed, and needs a feature the processor does not claim`,
  `${SIGNS['not-applicable']} ruled out by the suite, for every processor or for one like this`,
  `${SIGNS['not-run']} not run: the runner cannot set the test up for the processor`,
  `${SIGNS.disputed} disputed: we believe the test is invalid, for the reason its note gives, so it counts for no processor`,
  'Timed out: failed, as it ran for longer than a test may',
  'Wrong error: failed, as it raised an error with another code than the test expects',
  `${DIFFERENCE_SIGN} the processors' outputs or errors are not identical; open the note for each output and why they differ`,
].join(' · ');

/** A processor's mark for a test, as a table cell shows it. */
export function markCell({ mark, label }: TestRecord): string {
  return label === undefined ? SIGNS[mark] : `${SIGNS[mark]} ${label}`;
}

/** The longest excerpt of an output or a reason a note shows. */
const EXCERPT_LENGTH = 300;

/** Characters Markdown or HTML would read as markup inside a table cell. */
const MARKUP = /[&<>|*_`[\]\\~$]/g;

/** The repository's own location, as a path or in a file URL, which no report needs. */
const ROOT_PATTERN = new RegExp('(?:file:(?://)?)?' + RegExp.escape(ROOT), 'g');

/** Text made safe for a table cell, inside or outside inline HTML: markup characters as references, on one line. */
export function escapeCell(text: string): string {
  return text
    .replaceAll(ROOT_PATTERN, '')
    .replaceAll(/\s+/g, ' ')
    .replaceAll(MARKUP, (character) => `&#${character.codePointAt(0)};`);
}

/** The longest text a cell of a triage table shows. */
const CELL_LENGTH = 120;

/** Text made safe for one cell of a triage table, cut short. */
export function truncatedCell(text: string): string {
  return escapeCell(text).slice(0, CELL_LENGTH);
}

/** The start of a text, as a note shows it. */
export function excerpt(text: string): string {
  const flat = text.replaceAll(/\s+/g, ' ').trim();
  return escapeCell(flat.length > EXCERPT_LENGTH ? `${flat.slice(0, EXCERPT_LENGTH)}…` : flat);
}

/** The marks a tally counts, in the order it is shown. */
const TALLIED_MARKS = ['pass', 'fail', 'unsupported'] as const;

/** How a processor did on some tests: passes, failures, and failures of tests needing what it does not claim. */
export type Tally = Record<(typeof TALLIED_MARKS)[number], number>;

/** A processor's tally over some records. */
export function tally(records: Iterable<TestRecord | undefined>): Tally {
  const counted = { pass: 0, fail: 0, unsupported: 0 };
  for (const record of records) {
    if (record?.mark === 'pass' || record?.mark === 'fail' || record?.mark === 'unsupported') counted[record.mark]++;
  }
  return counted;
}

/** The highest percentage shown for a count short of all. */
const MAX_PARTIAL_PERCENT = 99.9;

/** The lowest percentage shown for a count above none. */
const MIN_PARTIAL_PERCENT = 0.1;

/** A share as a percentage: `100%` only when it is all of them, never `0.0%` when it is some. */
function formatPercent(count: number, all: number): string {
  if (count === all) return '100%';
  return `${Math.max(Math.min((count / all) * PERCENT, MAX_PARTIAL_PERCENT), MIN_PARTIAL_PERCENT).toFixed(1)}%`;
}

/** The tests a tally counts. */
export function total({ pass, fail, unsupported }: Tally): number {
  return pass + fail + unsupported;
}

/** A tally as a summary cell shows it: the share of the tests passed, failed and unsupported, leaving out none. */
export function score(counted: Tally): string {
  const all = total(counted);
  if (all === 0) return '–';
  const shown = TALLIED_MARKS.filter((mark) => counted[mark] > 0);
  return shown.map((mark) => `${formatPercent(counted[mark], all)} ${SIGNS[mark]}`).join(' · ');
}

/** A tally as counts: passes, failures and unsupported tests. */
export function counts(counted: Tally): string {
  return TALLIED_MARKS.map((mark) => `${counted[mark]} ${SIGNS[mark]}`).join(' · ');
}
