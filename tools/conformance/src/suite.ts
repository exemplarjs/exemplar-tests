/** The one way every suite is run: each test is excluded, run by a processor and judged, and what came of it recorded. */
import { availableParallelism } from 'node:os';
import { invokeAll } from '@exemplarjs/test-common';
import { type Claims, claimsOf } from './claims.ts';
import { type Mark, type TestRecord, classified } from './records.ts';
import { SAXON_HE } from './saxon-he.ts';
import { suiteRoot } from './suites.ts';
import { runInWorkers, StoppedError, TimedOutError } from './workers.ts';

/** What a run is of: a processor, what it claims on the suite, and the folder the suite's files are in. */
export interface Run {
  readonly processor: string;
  readonly claims: Claims;
  readonly root: string;
}

/** Creates one processor's runner over the tests of a run. */
type RunnerFactory<Test, Result> = (run: Run, tests: readonly Test[]) => Runner<Test, Result>;

/** What runs tests with one processor. */
export interface Runner<Test, Result> {
  /** Why the runner cannot set a test up for the processor, when it cannot. */
  notRunReason?(test: Test): string | undefined;
  run(test: Test): Result | Promise<Result>;
  /** Called when the last test has ended. */
  close?(): void;
}

/** How a test's result was judged: a pass, unless it has a reason or a mark that says otherwise. */
interface Judgment extends Pick<TestRecord, 'reason' | 'label' | 'output'> {
  /** `wrong-error` is an error with another code than the expected one. */
  readonly mark?: Mark | 'wrong-error';
}

/** One suite: its tests, what runs them with each processor, and how what a processor gives is judged. */
export interface Suite<Test, Result> {
  /** The suite's key among the technologies. */
  readonly id: string;
  /** The folder its files are in, when that is not the one `suites.json` names by the suite's key. */
  root?(): string | Promise<string>;
  /** How many worker threads run at once at most, each on its own share of the tests; none runs them all in this thread. */
  readonly workers?: number;
  readTests(root: string): Test[];
  /** Where the report lists a test. */
  entry(test: Test): Pick<TestRecord, 'category' | 'group' | 'name' | 'configuration'>;
  /** Why the suite rules a test out, when it does: for every processor, or for one with these claims. */
  exclusionReason?(test: Test, claims: Claims): string | undefined;
  /** The factory of each processor's runner, by key. */
  readonly runnerFactories: Readonly<Record<string, RunnerFactory<Test, Result>>>;
  judge(test: Test, result: Result, run: Run): Judgment;
  /** What a test needs that the processor does not claim, each with the reason the claims give. */
  unmetNotes?(test: Test, claims: Claims, result?: Result): string[];
}

/** A suite by its key, from the module that describes it. */
export async function suiteOf(id: string): Promise<Suite<unknown, unknown>> {
  const { suite } = (await import(`./${id}/collect.ts`)) as { suite: Suite<unknown, unknown> };
  return suite;
}

/** How many tests are run at once in this thread, for the processors that are asked asynchronously. */
const CONCURRENCY = 8;

/** A test's record from its judgment: unsupported when it failed and needs what the processor does not claim. */
function recordOf<Test>(
  suite: Pick<Suite<Test, never>, 'entry'>,
  test: Test,
  { mark: judged, reason, ...rest }: Judgment,
  unmetNotes: readonly string[] = []
): TestRecord {
  const fallback = reason === undefined ? 'pass' : 'fail';
  const mark = judged === 'wrong-error' ? 'fail' : (judged ?? fallback);
  // A test that needs what the processor lacks is said to need it, whatever error it raised.
  const label = judged === 'wrong-error' && unmetNotes.length === 0 ? 'Wrong error' : rest.label;
  return classified({ ...suite.entry(test), ...rest, label, mark, reason }, unmetNotes);
}

/** The record of a test a stopping error ended, whatever it expected. */
function stoppedRecordOf<Test, Result>(
  suite: Suite<Test, Result>,
  test: Test,
  error: Error,
  { claims }: Run
): TestRecord {
  const label = error instanceof TimedOutError ? 'Timed out' : undefined;
  return recordOf(suite, test, { reason: error.message, label }, suite.unmetNotes?.(test, claims));
}

/** Runs one test with a processor, judges its result and keeps what the processor gave. */
export async function runTest<Test, Result>(
  suite: Suite<Test, Result>,
  test: Test,
  runner: Runner<Test, Result>,
  run: Run
): Promise<TestRecord> {
  const exclusionReason = suite.exclusionReason?.(test, run.claims);
  if (exclusionReason !== undefined) return recordOf(suite, test, { mark: 'not-applicable', reason: exclusionReason });
  const notRunReason = runner.notRunReason?.(test);
  if (notRunReason !== undefined) return recordOf(suite, test, { mark: 'not-run', reason: notRunReason });
  try {
    const result = await runner.run(test);
    const judgment = suite.judge(test, result, run);
    return recordOf(suite, test, judgment, suite.unmetNotes?.(test, run.claims, result));
  } catch (error) {
    if (error instanceof StoppedError) return stoppedRecordOf(suite, test, error, run);
    // Among workers a fault of the runner's own fails its test, whatever that needs; elsewhere it ends the run.
    if (suite.workers === undefined) throw error;
    return recordOf(suite, test, { reason: `runner: ${String(error)}` });
  }
}

/** What runs a suite's tests with a processor, given those the suite does not rule out for it. */
export function runnerOf<Test, Result>(
  suite: Suite<Test, Result>,
  run: Run,
  tests: readonly Test[]
): Runner<Test, Result> {
  const createRunner = suite.runnerFactories[run.processor];
  if (createRunner === undefined)
    throw new Error(`Unknown processor ${run.processor}; choose from ${Object.keys(suite.runnerFactories).join(', ')}`);
  return createRunner(
    run,
    tests.filter((test) => suite.exclusionReason?.(test, run.claims) === undefined)
  );
}

/** Runs every test with one processor: in workers where the suite asks for them, but for Saxon-HE, which has a Java process. */
export async function collectSuite<Test, Result>(suite: Suite<Test, Result>, processor: string): Promise<TestRecord[]> {
  const root = await (suite.root?.() ?? suiteRoot(suite.id));
  const run = { processor, claims: claimsOf(processor, suite.id), root };
  const tests = suite.readTests(root);
  if (suite.workers !== undefined && processor !== SAXON_HE) {
    /** Creates the record of a test that stopped its worker. */
    const createStoppedRecord = (test: Test, error: Error) => stoppedRecordOf(suite, test, error, run);
    // A core for each, so that a test's time limit is not spent waiting for one.
    const workers = Math.min(suite.workers, availableParallelism());
    return runInWorkers({ suite: suite.id, run }, tests, workers, createStoppedRecord);
  }
  const runner = runnerOf(suite, run, tests);
  const records = await invokeAll(
    tests.map((test) => () => runTest(suite, test, runner, run)),
    CONCURRENCY
  );
  runner.close?.();
  return records;
}
