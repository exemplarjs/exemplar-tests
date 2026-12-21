/** A worker thread that runs a suite's tests in order with one processor, reporting each as it starts and ends. */
import { parentPort, workerData } from 'node:worker_threads';
import { runTest, runnerOf, suiteOf } from './suite.ts';
import { type WorkerMessage, type WorkerTask, reportStart } from './workers.ts';

const { suite: id, run, tests, from } = workerData as WorkerTask<unknown>;
const suite = await suiteOf(id);
const runner = runnerOf(suite, run, tests);
for (const [offset, test] of tests.entries()) {
  const index = from + offset;
  reportStart(index);
  // eslint-disable-next-line no-await-in-loop -- tests run in order, each reported as it starts
  const record = await runTest(suite, test, runner, run);
  parentPort?.postMessage({ index, record } satisfies WorkerMessage);
}
