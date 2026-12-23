import { PERCENT, anchor } from '@exemplarjs/test-common';
import type { DatasetEntry } from '../report.ts';

/** The datasets page, which has a section for each dataset. */
export const DATASETS_PAGE = 'datasets.md';

/** Text as a Markdown code span, so that markup in it shows as written. */
export function code(text: string): string {
  const fence = '`'.repeat(Math.max(0, ...[...text.matchAll(/`+/g)].map((run) => run[0].length)) + 1);
  return `${fence} ${text} ${fence}`;
}

/** A bulleted list, or nothing for no points. */
export function bullets(points: readonly string[]): string {
  return points.map((point) => `- ${point}`).join('\n');
}

/** A dataset's name as a link to its section on the datasets page. */
export function datasetLink({ title }: DatasetEntry): string {
  return `[${title}](${DATASETS_PAGE}${anchor(title)})`;
}

/** A share as a percentage; with no decimals, a small share above none shows as under 1%. */
export function percent(value: number | undefined, decimals = 0): string {
  if (value === undefined) return 'n/a';
  if (decimals > 0) return `${(PERCENT * value).toFixed(decimals)}%`;
  return value > 0 && value < 1 / PERCENT ? '<1%' : `${Math.floor(PERCENT * value)}%`;
}

/** Formats a count with thousands separators. */
export function count(value: number | undefined): string {
  return value?.toLocaleString('en-GB') ?? 'n/a';
}
