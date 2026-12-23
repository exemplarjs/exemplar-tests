import { readJson } from '@exemplarjs/test-common';
import { PACKAGE } from './paths.ts';
import type { TestRecord } from './records.ts';
import type { Technology } from './technologies.ts';

/** Why each test of a list is there, by the test's key. */
export type Reasons = Readonly<Record<string, string>>;

/** Reads `expected-failures.json`: the tests exemplar does not yet pass, keyed as `failureKey` names them. */
export function readExpectedFailures(): Reasons {
  return readJson(PACKAGE, 'expected-failures.json');
}

/** Reads `known-differences.json`: differences from a reference that need no fix in exemplar, keyed `reference/technology/test`. */
export function readKnownDifferences(): Reasons {
  return readJson(PACKAGE, 'known-differences.json');
}

/** Reads `disputed-tests.json`: the tests we believe are invalid, which count for no processor, keyed `technology/test`. */
export function readDisputedTests(): Reasons {
  return readJson(PACKAGE, 'disputed-tests.json');
}

/** exemplar's records with the reason each listed failure has, and what breaks the list. */
interface RatchetResult {
  readonly records: TestRecord[];
  readonly problems: string[];
}

/** The key a test is disputed under, whatever configuration it runs in, such as `xinclude/<test>`. */
function testKey(technology: Technology, record: TestRecord): string {
  return `${technology.id}/${technology.keyOf(record)}`;
}

/** A processor's records with each disputed test marked so, in place of what the processor made of it. */
export function withDisputedTests(technology: Technology, records: readonly TestRecord[]): TestRecord[] {
  const disputedTests = readDisputedTests();
  return records.map((record) => {
    const reason = disputedTests[testKey(technology, record)];
    if (reason === undefined) return record;
    const { category, group, name, configuration } = record;
    return { category, group, name, configuration, mark: 'disputed', reason };
  });
}

/** The key a test's failure is listed under: the test's own, and for an XML parser the configuration it ran under. */
function failureKey(technology: Technology, record: TestRecord): string {
  const key = testKey(technology, record);
  return record.configuration === undefined ? key : `${key}/${record.configuration}`;
}

/**
 * Holds exemplar's records to the expected failures, giving each listed failure its reason. An unlisted failure, a
 * listed test that does not fail, and an entry of either list that names no test are problems.
 */
export function ratchet(
  technology: Technology,
  records: readonly TestRecord[],
  failures: Reasons = readExpectedFailures()
): RatchetResult {
  const problems: string[] = [];
  const failureKeys = new Set<string>();
  const testKeys = new Set<string>();
  const marked = records.map((record) => {
    const key = failureKey(technology, record);
    failureKeys.add(key);
    testKeys.add(testKey(technology, record));
    const expectedFailureReason = failures[key];
    if (expectedFailureReason === undefined) {
      if (record.mark === 'fail') problems.push(`${key} fails, and is not listed: ${record.reason ?? ''}`);
      return record;
    }
    if (record.mark === 'fail') return { ...record, expectedFailureReason };
    problems.push(`${key} is listed, but is ${record.mark === 'pass' ? 'passed' : record.mark}`);
    return record;
  });
  for (const [reasons, found, status] of [
    [failures, failureKeys, 'listed'],
    [readDisputedTests(), testKeys, 'disputed'],
  ] as const) {
    for (const key of Object.keys(reasons)) {
      if (key.startsWith(`${technology.id}/`) && !found.has(key))
        problems.push(`${key} is ${status}, but is not in the suite`);
    }
  }
  return { records: marked, problems };
}
