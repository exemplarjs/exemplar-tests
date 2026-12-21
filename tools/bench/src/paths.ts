import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA as ALL_DATA } from '@exemplarjs/test-common';

/** The bench package's directory. */
export const PACKAGE = fileURLToPath(new URL('../', import.meta.url));

/** Where the datasets are kept in version control; XMark and the synthetic documents are generated there, untracked. */
export const DATA = path.join(ALL_DATA, 'bench');

/** The stylesheets the XSLT workloads run, one for each dataset that has one. */
export const STYLESHEETS = path.join(PACKAGE, 'stylesheets');

/** Where the reports are written; the tests write theirs apart. */
export const REPORTS = process.env['BENCH_REPORTS'] ?? path.join(PACKAGE, 'reports');
