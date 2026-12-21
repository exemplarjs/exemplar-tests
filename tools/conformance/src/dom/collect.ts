/** The DOM suite, run on exemplar's DOM and the JDK's. */
import { unmetNote } from '../claims.ts';
import { JDK } from '../processor.ts';
import type { Suite } from '../suite.ts';
import { jdkPlatform } from './jdk.ts';
import { type DomProblem, type DomTest, EXEMPLAR_PLATFORM, readDomTests, runDomTest } from './test-pages.ts';

/** How the suite is read, run and judged. */
export const suite: Suite<DomTest, DomProblem | undefined> = {
  id: 'dom',
  readTests: readDomTests,
  entry: ({ module, name }) => ({ category: module, group: 'tests', name }),
  runnerFactories: {
    exemplar: ({ root }) => ({ run: (test) => runDomTest(root, test, EXEMPLAR_PLATFORM) }),
    [JDK]({ root }) {
      const platform = jdkPlatform();
      return { run: (test) => runDomTest(root, test, platform), close: () => platform.close() };
    },
  },
  judge(_test, problem) {
    if (problem === undefined) return { output: { verdict: 'passes' } };
    // A test whose builder attribute the platform cannot set is one it cannot run at all.
    if ('skipped' in problem) return { mark: 'fail' };
    return { reason: problem.reason, output: { verdict: 'fails', message: problem.reason } };
  },
  unmetNotes: (_test, claims, problem) => (problem && 'skipped' in problem ? [unmetNote(claims, problem.skipped)] : []),
};
