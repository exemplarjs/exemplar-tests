/** The XSLT 3.0 suite. */
import { ASYNC, SYNCHRONOUS } from '@exemplarjs/xpath/internal';
import { driverRunner } from '../saxon-he.ts';
import type { Suite } from '../suite.ts';
import { type Outcome, judge } from '../test-sets/assertions.ts';
import { entry } from '../test-sets/catalog.ts';
import { exclusionReason, unmetNotes } from './applicability.ts';
import { JUDGES } from './assertions.ts';
import { type XsltTest, readXslt30Tests } from './catalog.ts';
import { exemplarRunner } from './exemplar.ts';
import { type ForeignResult, resultOf } from './foreign.ts';
import { outputOf, type XsltResult } from './result.ts';
import { saxonJsRunner } from './saxon-js.ts';

/** How the suite is read, run and judged. */
export const suite: Suite<XsltTest, Outcome<XsltResult>> = {
  id: 'xslt30',
  workers: 8,
  readTests: readXslt30Tests,
  entry,
  exclusionReason,
  runnerFactories: {
    exemplar: () => exemplarRunner(SYNCHRONOUS),
    'exemplar-async': () => exemplarRunner(ASYNC),
    'saxon-js-2': () => saxonJsRunner,
    'saxon-he': (_run, tests) =>
      driverRunner<XsltTest, ForeignResult, XsltResult>(
        {
          mainClass: 'xslt.SaxonHeXslt30',
          // The driver reads a test by its fields' names; the assertion is judged here.
          jobOf: ({ result: _result, ...job }) => job,
          resultOf: (_test, foreignResult) => resultOf(foreignResult),
        },
        tests
      ),
  },
  judge(test, outcome) {
    // Written out first, as judging may run the stylesheet again.
    const output = outputOf(outcome);
    return { ...judge(test.result, outcome, test, JUDGES), output };
  },
  unmetNotes,
};
