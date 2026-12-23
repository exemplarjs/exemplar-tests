import { describe, expect, it } from 'vitest';
import { claimsOf } from '../../src/claims.ts';
import type { TestRecord } from '../../src/records.ts';
import { runInWorkers } from '../../src/workers.ts';
import type { SlowTest } from '../helpers/slow/collect.ts';

/** The helper suite, as a worker imports a suite: by its folder below the sources. */
const job = {
  suite: '../test/helpers/slow',
  run: { processor: 'slow', claims: claimsOf('exemplar', 'slow'), root: '' },
};

/** A time limit short enough for the tests to be quick, and long enough for a run of half of it. */
const TIME_LIMIT_SECONDS = 0.4;

/** A run of half the limit, so that three of them take longer than it. */
const HALF_TIME_LIMIT_MILLISECONDS = 200;

/** Each test's record, or the reason its worker stopped. */
function stopped(test: SlowTest, error: Error): TestRecord {
  return { category: 'slow', group: 'slow', name: test.name, mark: 'fail', reason: error.message };
}

describe('the time limit of a test run in a worker', () => {
  it('is given afresh to each run of a test that restarts it, and ends a test that does not or a run longer than it', async () => {
    const tests: SlowTest[] = [
      { name: 'restarted', runs: 3, millisecondsPerRun: HALF_TIME_LIMIT_MILLISECONDS, restartsTimeLimit: true },
      { name: 'not restarted', runs: 3, millisecondsPerRun: HALF_TIME_LIMIT_MILLISECONDS, restartsTimeLimit: false },
      { name: 'one long run', runs: 1, millisecondsPerRun: 3 * HALF_TIME_LIMIT_MILLISECONDS, restartsTimeLimit: false },
    ];
    const records = await runInWorkers(job, tests, 1, stopped, TIME_LIMIT_SECONDS);
    expect(records.map(({ name, mark, reason }) => ({ name, mark, reason }))).toEqual([
      { name: 'restarted', mark: 'pass', reason: undefined },
      { name: 'not restarted', mark: 'fail', reason: 'took longer than 0.4 s' },
      { name: 'one long run', mark: 'fail', reason: 'took longer than 0.4 s' },
    ]);
  });
});
