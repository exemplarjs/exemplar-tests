/** A `|` as a table cell must hold it, since a bare one ends the cell even inside a code span. */
const ESCAPED_BAR = String.raw`\|`;

/** A Markdown table row. */
function row(cells: readonly string[]): string {
  return `| ${cells.map((cell) => cell.replaceAll('|', ESCAPED_BAR)).join(' | ')} |`;
}

/** Whether a table's column holds numbers, which are right-aligned. */
type ColumnPredicate = (heading: string, column: number) => boolean;

/** A Markdown table with a heading row; every column but the first holds numbers unless `isNumeric` says otherwise. */
export function table(
  headings: readonly string[],
  rows: readonly (readonly string[])[],
  isNumeric: ColumnPredicate = (_, column) => column > 0
): string {
  const alignment = headings.map((heading, column) => (isNumeric(heading, column) ? '---:' : '---'));
  return [headings, alignment, ...rows].map((cells) => row(cells)).join('\n');
}

/** A Markdown table whose columns all hold text. */
export function textTable(headings: readonly string[], rows: readonly (readonly string[])[]): string {
  return table(headings, rows, () => false);
}

/** Blocks of Markdown, such as headings, paragraphs and tables, with a blank line between them; empty ones are left out. */
export function blocks(...markdown: readonly string[]): string {
  return markdown.filter((block) => block !== '').join('\n\n');
}

/** Folds blocks away under a summary line, as GitHub shows `<details>`. */
export function folded(summary: string, ...markdown: readonly string[]): string {
  return blocks(`<details><summary>${summary}</summary>`, ...markdown, '</details>');
}

/** The link to a heading on its page, as GitHub and most Markdown viewers name it. */
export function anchor(heading: string): string {
  return `#${heading
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}\s_-]/gu, '')
    .replaceAll(/\s/g, '-')}`;
}
