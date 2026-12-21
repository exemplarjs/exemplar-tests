/** Saxon-HE, the Java reference for XPath and XSLT, run as a batch: jobs in a JSON file, results as JSON lines. */
import { spawnSync } from 'node:child_process';
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { BYTES_PER_GIB, javaArguments, javaExecutable, messageOf } from '@exemplarjs/test-common';
import { shortened } from './records.ts';
import type { Runner } from './suite.ts';
import type { Outcome, RaisedError } from './test-sets/assertions.ts';
import type { SuiteTest } from './test-sets/catalog.ts';
import { HEAP_MB, STACK_MB, StoppedError, TEST_TIME_LIMIT_SECONDS, TimedOutError } from './workers.ts';

/** Saxon-HE's key among the processors. */
export const SAXON_HE = 'saxon-he';

/** The JVM settings for a driver: the heap and the stack every processor is given. */
const JVM_OPTIONS = [`-Xmx${HEAP_MB}m`, `-Xss${STACK_MB}m`];

/** How a driver is run: what it prints is kept for the message of one that cannot run. */
const SPAWN_OPTIONS = { encoding: 'utf8', maxBuffer: BYTES_PER_GIB } as const;

/** The code a driver gives the error of a job that ran out of time. */
const TIMEOUT_CODE = 'timeout';

/** The `satisfied` flag of a dependency on processors that do not meet the requirement. */
const UNSATISFIED = false;

/** What a driver writes for a job: the error the test raised, or what its result is read from. */
type Line<Answer> = { readonly error: RaisedError } | ({ readonly error?: undefined } & Answer);

/**
 * Runs a driver class over jobs and gives each job's result line, or what stopped it, in the jobs' order. A driver
 * process stops after a job that runs out of time, or dies; another goes on from the job after the last it wrote. Two
 * in a row that write nothing are taken for a driver that cannot run, which ends the run.
 */
function runDriver<Answer>(mainClass: string, jobs: readonly unknown[]): (Line<Answer> | StoppedError)[] {
  using tempDir = mkdtempDisposableSync(path.join(tmpdir(), 'saxon-he-'));
  const jobsFile = path.join(tempDir.path, 'jobs.json');
  const linesFile = path.join(tempDir.path, 'results.jsonl');
  const command = [...javaArguments(mainClass, JVM_OPTIONS), jobsFile, linesFile, String(TEST_TIME_LIMIT_SECONDS)];
  const lines: (Line<Answer> | StoppedError)[] = [];
  let hasWritten = true;
  while (lines.length < jobs.length) {
    writeFileSync(jobsFile, JSON.stringify(jobs.slice(lines.length)));
    writeFileSync(linesFile, '');
    const { status, stderr, error } = spawnSync(javaExecutable(), command, SPAWN_OPTIONS);
    const written = readFileSync(linesFile, 'utf8').split('\n').filter(Boolean);
    for (const each of written) {
      const line = JSON.parse(each) as Line<Answer>;
      lines.push(line.error?.code === TIMEOUT_CODE ? new TimedOutError() : line);
    }
    if (written.length === 0 && !hasWritten)
      throw new Error(`${mainClass} cannot run: ${error ? messageOf(error) : shortened(stderr)}`);
    hasWritten = written.length > 0;
    // A process that wrote nothing died on its first job.
    if (!hasWritten) lines.push(new StoppedError(`The driver exited with ${status}`));
  }
  return lines;
}

/** How a test asks Saxon-HE to be set, by either suite's names for what a user may set. */
function settingsOf({ dependencies }: SuiteTest) {
  const hasDependency = (type: string, value: string, satisfied = true) =>
    dependencies.some((each) => each.type === type && each.value === value && each.satisfied === satisfied);
  return {
    xmlVersion: hasDependency('xml-version', '1.1') || hasDependency('feature', 'XML_1.1') ? '1.1' : '1.0',
    xsdVersion: hasDependency('xsd-version', '1.0') || hasDependency('feature', 'XSD_1.1', UNSATISFIED) ? '1.0' : '1.1',
    defaultLanguage: dependencies.find(({ type }) => type === 'default-language')?.value ?? 'en',
  };
}

/** How a suite's tests are put to its driver. */
interface Driver<Test, Answer, Result> {
  readonly mainClass: string;
  /** Why the driver cannot set a test up, when it cannot. */
  notRunReason?(test: Test): string | undefined;
  /** A test as the driver is told of it. */
  jobOf(test: Test): object;
  /** A test's result, from what the driver answered. */
  resultOf(test: Test, answer: Answer): Result;
}

/** What runs tests with Saxon-HE: the driver runs all those it can when the runner is made, and each is then looked up. */
export function driverRunner<Test extends SuiteTest, Answer, Result>(
  driver: Driver<Test, Answer, Result>,
  tests: readonly Test[]
): Runner<Test, Outcome<Result>> {
  const notRunReason = (test: Test) => driver.notRunReason?.(test);
  const runnable = tests.filter((test) => notRunReason(test) === undefined);
  const lines = runDriver<Answer>(
    driver.mainClass,
    runnable.map((test) => ({ ...driver.jobOf(test), ...settingsOf(test) }))
  );
  const linesByTest = new Map(runnable.map((test, index) => [test, lines[index]]));
  return {
    notRunReason,
    run(test) {
      const line = linesByTest.get(test) as Line<Answer> | StoppedError;
      if (line instanceof StoppedError) throw line;
      if (line.error !== undefined) return { kind: 'error', ...line.error };
      return { kind: 'value', ...driver.resultOf(test, line) };
    },
  };
}
