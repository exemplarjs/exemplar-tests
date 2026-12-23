import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { driverRunner } from '../../src/saxon-he.ts';
import { type Suite, runTest } from '../../src/suite.ts';
import { type SuiteTest, entry } from '../../src/test-sets/catalog.ts';

/** Puts a shell script in Java's place, until the folder it is in is disposed of. */
function stubJava(script: string) {
  const home = mkdtempDisposableSync(path.join(tmpdir(), 'java-home-'));
  const java = path.join(home.path, 'bin', 'java');
  mkdirSync(path.dirname(java));
  writeFileSync(java, `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  vi.stubEnv('JAVA_HOME', home.path);
  return home;
}

const driver = { mainClass: 'xpath.SaxonHeQt3', jobOf: ({ name }: SuiteTest) => ({ name }), resultOf: () => ({}) };

afterEach(() => vi.unstubAllEnvs());

describe('driverRunner', () => {
  it('ends the run, saying why, when Java cannot start the driver', () => {
    using _home = stubJava('echo "UnsupportedClassVersionError" >&2; exit 1');
    const tests = ['first', 'second', 'third'].map((name) => ({ name, dependencies: [] }) as unknown as SuiteTest);
    expect(() => driverRunner(driver, tests)).toThrow(/UnsupportedClassVersionError/);
  });

  it.each([
    // The last two arguments are the file for the results and the time limit.
    [
      'timed out',
      `shift $(($# - 2)); echo '{"error":{"code":"timeout","message":""}}' > "$1"`,
      { reason: 'took longer than 60 s', label: 'Timed out' },
    ],
    ['made its driver exit', 'exit 137', { reason: 'The driver exited with 137' }],
  ])('fails a test that %s, even one that expects an error', async (_how, script, failure) => {
    using _home = stubJava(script);
    const test = { name: 'slow', dependencies: [] } as unknown as SuiteTest;
    const suite = { id: 'qt3', workers: 1, entry, judge: () => ({ mark: 'pass' }) } as unknown as Suite<
      SuiteTest,
      unknown
    >;
    const run = { processor: 'saxon-he', claims: {}, root: '' } as Parameters<typeof runTest>[3];
    expect(await runTest(suite, test, driverRunner(driver, [test]), run)).toMatchObject({ mark: 'fail', ...failure });
  });
});
