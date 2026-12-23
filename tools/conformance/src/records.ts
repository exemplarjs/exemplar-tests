import { existsSync } from 'node:fs';
import path from 'node:path';
import { readJson, sha256, writeJson } from '@exemplarjs/test-common';
import { REPORTS } from './paths.ts';

/**
 * How a test went for one processor. `unsupported` is a failure of a test that needs something the
 * processor does not claim to have; `not-applicable` is a test the suite itself rules out, for every
 * processor or for one like this; `not-run` is one the runner cannot set up; `disputed` is one that
 * `disputed-tests.json` lists as invalid, which counts for no processor.
 */
export type Mark = 'pass' | 'fail' | 'unsupported' | 'not-applicable' | 'not-run' | 'disputed';

/** How a test failed: it ran for longer than it may, or raised an error with another code than the expected one. */
type FailureLabel = 'Timed out' | 'Wrong error';

/**
 * What a processor gave for a test, in the form processors are compared by. Two outputs are the
 * same when their verdicts are, and their texts are too where both have one.
 */
export interface Output {
  /** What must match: `value`, an error with its code, or a parser's verdict. */
  readonly verdict: string;
  /** The result written out. */
  readonly text?: string | undefined;
  /** The result's tree as XML, whatever method it was serialized with. */
  readonly tree?: string | undefined;
  /** What the processor said of an error; shown, never compared. */
  readonly message?: string | undefined;
}

/** One test's result for one processor. */
export interface TestRecord {
  /** The page the test is reported on: a folder of test sets, or a collection. */
  readonly category: string;
  /** The section of the page: a test set, or a kind of test. */
  readonly group: string;
  readonly name: string;
  readonly mark: Mark;
  /** Why it failed, did not apply, was not run or is disputed. */
  readonly reason?: string | undefined;
  /** How it failed, where the report says so beside its mark. */
  readonly label?: FailureLabel | undefined;
  /** For `unsupported`: what the test needs that the processor does not claim. */
  readonly needs?: string | undefined;
  /** For exemplar: the reason `expected-failures.json` lists the failure with. */
  readonly expectedFailureReason?: string | undefined;
  /** For an XML parser: the configuration the test ran under. */
  readonly configuration?: string | undefined;
  readonly output?: Output | undefined;
}

/** The longest reason or message a record keeps of what a processor said. */
const REASON_LENGTH = 200;

/** The start of a reason or message, as a record keeps it. */
export function shortened(text: string): string {
  return text.slice(0, REASON_LENGTH);
}

/** What a step gives, or undefined when it throws, for an output a processor cannot give. */
export function attempt<Value>(step: () => Value): Value | undefined {
  try {
    return step();
  } catch {
    return undefined;
  }
}

/** One processor's results for one technology's suite. */
export interface ProcessorResults {
  readonly technology: string;
  /** The processor's key, as `known-differences.json` names it. */
  readonly processor: string;
  /** The processor's name as a column heading. */
  readonly title: string;
  readonly version: string;
  readonly records: readonly TestRecord[];
}

/** Where the suites' results are kept between running them and writing the report. */
const RESULTS = path.join(REPORTS, 'results');

/** The longest text an output keeps whole. */
const TEXT_LENGTH = 4000;

/** Characters of a digest kept after a text that was cut. */
const DIGEST_LENGTH = 16;

/** A text as an output keeps it: whole, or cut with a digest of all of it, so that equal texts stay equal. */
export function capped(text: string): string {
  if (text.length <= TEXT_LENGTH) return text;
  const digest = sha256(text).slice(0, DIGEST_LENGTH);
  return `${text.slice(0, TEXT_LENGTH)}… (${text.length} characters, sha256 ${digest})`;
}

/** The file a processor's results for a technology are kept in. */
function resultsFile(technology: string, processor: string): string {
  return path.join(RESULTS, technology, `${toFileName(processor)}.json`);
}

/** A name as a file name. */
export function toFileName(name: string): string {
  return name.replaceAll(/[^\w.-]+/g, '-');
}

/** Writes one processor's results to its file. */
export function writeResultsFile(results: ProcessorResults): void {
  writeJson(resultsFile(results.technology, results.processor), results, 0);
}

/** Reads one processor's results for a technology; undefined when it has not been run. */
export function readProcessorResults(technology: string, processor: string): ProcessorResults | undefined {
  const file = resultsFile(technology, processor);
  return existsSync(file) ? readJson(file) : undefined;
}

/** A failing record as the claims see it: `unsupported` when the test needs something the processor does not claim. */
export function classified(record: TestRecord, unmetNotes: readonly string[]): TestRecord {
  if (record.mark !== 'fail' || unmetNotes.length === 0) return record;
  return { ...record, mark: 'unsupported', needs: unmetNotes.join('; ') };
}
