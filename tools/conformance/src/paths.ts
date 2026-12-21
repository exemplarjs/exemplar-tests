import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA as ALL_DATA } from '@exemplarjs/test-common';

/** The conformance package's directory. */
export const PACKAGE = fileURLToPath(new URL('../', import.meta.url));

/** Where the suites are kept, unpacked, in version control. */
export const DATA = path.join(ALL_DATA, 'conformance');

/** Where the runs keep their results and the report its pages; the tests keep theirs apart. */
export const REPORTS = process.env['CONFORMANCE_REPORTS'] ?? path.join(PACKAGE, 'reports');
