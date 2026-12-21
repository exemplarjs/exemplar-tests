/**
 * Runs tests in worker threads, each worker restarted after a test that runs out of time, memory or stack, so that
 * one test cannot end a run. The limits are the ones the Java drivers are given, so every processor has the same.
 */
import { Worker, parentPort } from 'node:worker_threads';
import { MILLISECONDS_PER_SECOND, messageOf } from '@exemplarjs/test-common';
import { type TestRecord, shortened } from './records.ts';
import type { Run } from './suite.ts';

/** How long one test may run before it counts as failed. */
export const TEST_TIME_LIMIT_SECONDS = 60;

/** What ends a test without a result, whatever the test expects: what ran it stopped. */
export class StoppedError extends Error {
  override readonly name: string = 'StoppedError';
}

/** What ends a test that runs for longer than it may. */
export class TimedOutError extends StoppedError {
  override readonly name = 'TimedOutError';

  constructor(seconds = TEST_TIME_LIMIT_SECONDS) {
    super(`took longer than ${seconds} s`);
  }
}

/** The stack a test runs with, in megabytes. */
export const STACK_MB = 64;

/** The heap a worker or a Saxon-HE driver may use, so that a test building a vast sequence fails alone instead of ending the run. */
export const HEAP_MB = 6144;

/** The script each worker runs. */
const WORKER_SCRIPT = new URL('worker.ts', import.meta.url);

/** The suite a worker runs tests of, by key, and the run they are part of. */
interface WorkerJob {
  readonly suite: string;
  readonly run: Run;
}

/** What a worker is told: its job, and the tests from the one it starts at. */
export interface WorkerTask<Test> extends WorkerJob {
  readonly tests: readonly Test[];
  readonly from: number;
}

/** What a worker reports: a test by its index, without a record as it starts and with one as it ends. */
export interface WorkerMessage {
  readonly index: number;
  readonly record?: TestRecord;
}

/** The test this worker thread is running, by its index; undefined outside a worker. */
let runningIndex: number | undefined;

/** Reports from a worker thread that a test starts, which starts its time limit. */
export function reportStart(index: number): void {
  runningIndex = index;
  parentPort?.postMessage({ index } satisfies WorkerMessage);
}

/** Gives the running test its time limit afresh, for a runner that runs its stylesheet again; nothing outside a worker. */
export function restartTimeLimit(): void {
  if (runningIndex !== undefined) reportStart(runningIndex);
}

/** Makes the record of a test that stopped its worker, from the error that says why. */
type StoppedRecordFactory<Test> = (test: Test, error: Error) => TestRecord;

/** Runs tests in one worker from `from`; resolves with the index to go on from, past any test that stopped the worker. */
function runWorker<Test>(
  job: WorkerJob,
  tests: readonly Test[],
  from: number,
  records: TestRecord[],
  createStoppedRecord: StoppedRecordFactory<Test>,
  timeLimitSeconds: number
): Promise<number> {
  return new Promise((resolve) => {
    const worker = new Worker(WORKER_SCRIPT, {
      workerData: { ...job, tests: tests.slice(from), from } satisfies WorkerTask<Test>,
      resourceLimits: { maxOldGenerationSizeMb: HEAP_MB, stackSizeMb: STACK_MB },
    });
    let current: number | undefined;
    let timer: NodeJS.Timeout | undefined;
    let settled = false;
    /** Records the current test as failed and goes on after it; a worker that failed before any test fails them all. */
    const fail = (error: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const last = current ?? tests.length - 1;
      for (let index = current ?? from; index <= last; index++)
        records[index] ??= createStoppedRecord(tests[index] as Test, error);
      resolve(last + 1);
      void worker.terminate();
    };
    worker.on('message', ({ index, record }: WorkerMessage) => {
      if (settled) return;
      // A test's start, or a further run of it, starts its time limit afresh.
      if (record === undefined) {
        current = index;
        clearTimeout(timer);
        timer = setTimeout(() => fail(new TimedOutError(timeLimitSeconds)), timeLimitSeconds * MILLISECONDS_PER_SECOND);
        return;
      }
      clearTimeout(timer);
      records[index] = record;
    });
    worker.on('error', (error) => {
      const message = shortened(messageOf(error));
      fail(new Error(`stopped its worker: ${message}`));
    });
    // After its last test a worker exits, with that test's record already made.
    worker.on('exit', (code) => fail(new Error(`stopped its worker, which exited with ${code}`)));
  });
}

/** Runs tests with a job's suite and processor across workers, each taking every n-th test; the records are in the tests' order. */
export async function runInWorkers<Test>(
  job: WorkerJob,
  tests: readonly Test[],
  workers: number,
  createStoppedRecord: StoppedRecordFactory<Test>,
  timeLimitSeconds = TEST_TIME_LIMIT_SECONDS
): Promise<TestRecord[]> {
  /** Runs one stripe of the tests, restarting the worker after any test that stops it. */
  const runStripe = async (stripe: number): Promise<TestRecord[]> => {
    const stripeTests = tests.filter((_test, index) => index % workers === stripe);
    const records: TestRecord[] = [];
    for (let from = 0; from < stripeTests.length;) {
      // eslint-disable-next-line no-await-in-loop -- each worker starts where the one before it stopped
      from = await runWorker(job, stripeTests, from, records, createStoppedRecord, timeLimitSeconds);
    }
    return records;
  };
  // Striped, so that the slow tests a catalog keeps together are shared out.
  const recordsByStripe = await Promise.all(Array.from({ length: workers }, (_, stripe) => runStripe(stripe)));
  return tests.map((_test, index) => recordsByStripe[index % workers]?.[Math.floor(index / workers)] as TestRecord);
}
