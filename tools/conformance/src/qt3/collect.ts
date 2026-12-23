/** The QT3 suite, run as XPath 3.1. */
import { exemplarAsyncXPathAdapter, exemplarXPathAdapter, saxonJs2XPathAdapter } from '@exemplarjs/adapters';
import { type Output, attempt, capped, shortened } from '../records.ts';
import type { Suite } from '../suite.ts';
import { type Outcome, explained, judge, NO_CODE } from '../test-sets/assertions.ts';
import { entry } from '../test-sets/catalog.ts';
import { adapterRunner } from './adapter.ts';
import { exclusionReason, unmetNotes } from './applicability.ts';
import { type XPathResult, JUDGES } from './assertions.ts';
import { type Qt3Test, readQt3Tests } from './catalog.ts';
import { saxonHeRunner } from './saxon-he.ts';

/** The environment variables QT3's environment-variable tests ask the runner to set, which its workers and drivers inherit. */
Object.assign(process.env, { QTTEST: '42', QTTEST2: 'other', QTTESTEMPTY: '' });

/** What a processor gave for a test, in the form processors are compared by. */
function outputOf(outcome: Outcome<XPathResult>): Output {
  if (outcome.kind === 'error') {
    // A code in no namespace is written as its local name, as some processors write it.
    const code = outcome.code === NO_CODE ? 'without a code' : outcome.code.replace(/^Q\{\}/, '');
    return { verdict: `error ${code}`, message: outcome.message };
  }
  const text = attempt(() => outcome.adaptive()) ?? attempt(() => outcome.xml());
  return { verdict: 'result', text: text && capped(text) };
}

/** How the suite is read, run and judged. */
export const suite: Suite<Qt3Test, Outcome<XPathResult>> = {
  id: 'qt3',
  // One, so that each document is parsed once and shared by a processor's tests.
  workers: 1,
  readTests: readQt3Tests,
  entry,
  exclusionReason,
  runnerFactories: {
    exemplar: () => adapterRunner(exemplarXPathAdapter),
    'exemplar-async': () => adapterRunner(exemplarAsyncXPathAdapter),
    'saxon-js-2': () => adapterRunner(saxonJs2XPathAdapter),
    'saxon-he': (_run, tests) => saxonHeRunner(tests),
  },
  judge(test, outcome) {
    const output = outputOf(outcome);
    const judgment = judge(test.result, outcome, test, JUDGES);
    const { mark } = judgment;
    if (mark === 'pass' || mark === 'not-run') return { ...judgment, output };
    if (mark === 'wrong-error') return { ...judgment, reason: shortened(judgment.reason ?? ''), output };
    // Any other failure's reason is the error raised; the report shows the results that differ.
    return { mark, reason: outcome.kind === 'error' ? shortened(explained(outcome)) : undefined, output };
  },
  unmetNotes,
};
