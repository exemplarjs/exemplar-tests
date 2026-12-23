import { expect } from 'vitest';
import { titleAndVersion } from '../../src/processor.ts';
import type { ProcessorResults, TestRecord } from '../../src/records.ts';
import { type Suite, collectSuite, suiteOf } from '../../src/suite.ts';

/** What a test's record is expected to say: its mark, and its label and reason where they matter. */
export type ExpectedRecord = Partial<Pick<TestRecord, 'mark' | 'label' | 'reason' | 'needs'>>;

/** The records each processor is expected to give for some tests, by processor and then by test name. */
export type ExpectedRecords = Readonly<Record<string, Readonly<Record<string, ExpectedRecord>>>>;

/** How long a test may take that runs suite tests with a processor, some of which start a Java process. */
export const SUITE_TIMEOUT = 120_000;

/** Each suite's tests, read once for a test file, as a catalog takes a moment to read. */
const testsBySuite = new Map<string, readonly unknown[]>();

/**
 * The records of some tests of a suite, by name, collected as a run collects them, but in this thread unless
 * `runIn` is `'workers'`, so that coverage sees the runner. In this thread no test has a time limit, and a fault of the
 * runner's own ends the call rather than failing its test.
 */
export async function collectRecords(
  id: string,
  processor: string,
  names: readonly string[],
  runIn: 'thread' | 'workers' = 'thread'
): Promise<TestRecord[]> {
  const { workers, ...suite }: Suite<unknown, unknown> = await suiteOf(id);
  const readTests = (root: string): unknown[] => {
    const tests = testsBySuite.get(id) ?? suite.readTests(root);
    testsBySuite.set(id, tests);
    return tests.filter((test) => names.includes(suite.entry(test).name));
  };
  return collectSuite(
    { ...suite, readTests, ...(runIn === 'workers' && workers !== undefined && { workers }) },
    processor
  );
}

/** Collects some tests of a suite with a processor, as the results a run keeps, without keeping them. */
export async function collectResults(
  id: string,
  processor: string,
  names: readonly string[]
): Promise<ProcessorResults> {
  return {
    technology: id,
    processor,
    ...titleAndVersion(processor),
    records: await collectRecords(id, processor, names),
  };
}

/** Collects the tests an expectation names with a processor, and checks each record by its test's name. */
export async function expectRecords(id: string, processor: string, expected: ExpectedRecords[string]): Promise<void> {
  const records = await collectRecords(id, processor, Object.keys(expected));
  expect(Object.fromEntries(records.map((record) => [record.name, record]))).toMatchObject(expected);
}

/** A reason that starts with some text, for an expectation. */
export function stringStartingWith(text: string): string {
  return expect.stringMatching(new RegExp(`^${RegExp.escape(text)}`)) as string;
}
