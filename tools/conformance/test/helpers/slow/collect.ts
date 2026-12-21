/** A suite for the workers' own tests: each test makes some runs of a set length, as a runner that runs a stylesheet again does. */
import type { Suite } from '../../../src/suite.ts';
import { restartTimeLimit } from '../../../src/workers.ts';

/** A test of so many runs, each so long, that gives each later run the time limit afresh, or not. */
export interface SlowTest {
  readonly name: string;
  readonly runs: number;
  readonly millisecondsPerRun: number;
  readonly restartsTimeLimit: boolean;
}

/** Spins the thread for a while, as a run of a stylesheet does. */
function spinFor(milliseconds: number): void {
  const end = performance.now() + milliseconds;
  while (performance.now() < end);
}

/** The suite, read from no folder: the workers are given its tests. */
export const suite: Suite<SlowTest, true> = {
  id: 'slow',
  readTests: () => [],
  entry: ({ name }) => ({ category: 'slow', group: 'slow', name }),
  runnerFactories: {
    slow: () => ({
      run({ runs, millisecondsPerRun, restartsTimeLimit }) {
        for (let run = 0; run < runs; run++) {
          if (run > 0 && restartsTimeLimit) restartTimeLimit();
          spinFor(millisecondsPerRun);
        }
        return true;
      },
    }),
  },
  judge: () => ({}),
};
