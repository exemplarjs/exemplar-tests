import { readSuites, suiteRoot } from '../../src/suites.ts';

/** Fetches every missing suite once, before the test files start, so that no two of them fetch one at the same time; suites fetched on demand are left to their tools. */
export default async function setup(): Promise<void> {
  for (const [name, spec] of Object.entries(readSuites())) {
    // eslint-disable-next-line no-await-in-loop -- one download at a time, sparing the servers
    if (!(spec.kind === 'archive' && spec.onDemand === true)) await suiteRoot(name);
  }
}
