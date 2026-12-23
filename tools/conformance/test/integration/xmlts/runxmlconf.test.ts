import { describe, expect, it } from 'vitest';
import { type Configuration, libxmljs4Adapter } from '@exemplarjs/adapters';
import { readJson } from '@exemplarjs/test-common';
import { PACKAGE } from '../../../src/paths.ts';
import type { Output } from '../../../src/records.ts';
import { suiteRoot } from '../../../src/suites.ts';
import { outputOf, parseTest, suite } from '../../../src/xmlts/collect.ts';

/** What libxml2's own suite program, runxmlconf, saw for one test. */
interface RunxmlconfResult {
  readonly configuration: Configuration;
  readonly outcome: 'rejected' | 'accepted' | 'valid' | 'invalid';
}

const runxmlconfResults = readJson<Record<string, RunxmlconfResult>>(
  PACKAGE,
  'test',
  'fixtures',
  'runxmlconf-2.9.13.json'
);

/** Reduces a parser's verdict to what runxmlconf can tell apart. */
function toRunxmlconfOutcome({ verdict }: Output, configuration: Configuration): RunxmlconfResult['outcome'] {
  if (verdict === 'rejected') return 'rejected';
  if (configuration !== 'validating') return 'accepted';
  return verdict === 'accepted' ? 'valid' : 'invalid';
}

describe("the suite's tests and configurations, read by libxml2 through libxmljs4", () => {
  it('agree with runxmlconf on every test both run', async () => {
    const root = await suiteRoot('xmlts');
    const tests = new Map(suite.readTests(root).map((test) => [`${test.id} ${test.configuration}`, test]));
    const disagreements = await Promise.all(
      Object.entries(runxmlconfResults).map(async ([id, { configuration, outcome }]) => {
        const test = tests.get(`${id} ${configuration}`);
        if (test === undefined) return `${id} (${configuration}): not in the suite`;
        const actual = toRunxmlconfOutcome(
          outputOf(await parseTest(libxmljs4Adapter, test, root), configuration),
          configuration
        );
        return actual === outcome ? undefined : `${id} (${configuration}): ${actual}, not ${outcome}`;
      })
    );
    expect(disagreements.filter(Boolean)).toEqual([]);
  }, 300_000);
});
