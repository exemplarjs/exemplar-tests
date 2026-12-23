/** Writes the report's pages and charts again from a run's measurements, `reports/bench.json` unless a file is named, timing nothing. */
import path from 'node:path';
import { parseArgs } from 'node:util';
import { readJson } from '@exemplarjs/test-common';
import { REPORTS } from './paths.ts';
import { type BenchReport, writeReportPages } from './report.ts';

const [file = path.join(REPORTS, 'bench.json')] = parseArgs({ allowPositionals: true }).positionals;
await writeReportPages(readJson<BenchReport>(file));
console.log(`Wrote the report's pages from ${file} into ${REPORTS}`);
