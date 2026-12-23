/** Judges the assertions of the suites made of test sets: the combinations and errors here, the rest by each suite's own judges. */
import { messageOf } from '@exemplarjs/test-common';
import { collapseWhitespace } from '@exemplarjs/xml/internal';
import { ERROR_NAMESPACE } from '@exemplarjs/xpath/internal';
import type { Mark } from '../records.ts';
import type { XmlElement } from '../xml-element.ts';
import { type SuiteTest, expandedName } from './catalog.ts';

/** An error a processor raised. */
export interface RaisedError {
  /** Its code: the local name of a standard one, `Q{uri}local` for another, or `NO_CODE`. */
  readonly code: string;
  readonly message: string;
  /** The codes of the errors suppressed with it, as a compiler that reports several may give them. */
  readonly suppressedCodes?: readonly string[];
}

/** What stands for the code of an error that has none. */
export const NO_CODE = 'none';

/** What a processor threw, as an outcome holds it. */
export function toRaisedError(error: unknown): RaisedError {
  const code = (error as { code?: unknown } | null)?.code;
  const normalizedCode =
    typeof code === 'string' ? code.replace(/^err:/, '').replace(`Q{${ERROR_NAMESPACE}}`, '') : NO_CODE;
  return { code: normalizedCode, message: messageOf(error) };
}

/** An error as a failure's reason shows it: its message, after its code unless the message begins with that. */
export function explained({ code, message }: RaisedError): string {
  const codeText = code === NO_CODE ? 'no code' : code;
  return message.startsWith(codeText) ? message : `${codeText}: ${message}`;
}

/** What running a test gave: its result, or the error it raised. */
export type Outcome<Result> = ({ readonly kind: 'value' } & Result) | ({ readonly kind: 'error' } & RaisedError);

/** What every suite's result may hold. */
export interface SuiteResult {
  /** The error serializing the result raised, when the test itself raised none. */
  readonly serializationError?: RaisedError | undefined;
}

/** How a test's outcome compares with its assertion; `wrong-error` is an error with another code than the expected one. */
export interface AssertionJudgment {
  readonly mark: Mark | 'wrong-error';
  /** Why it is not a pass. */
  readonly reason?: string;
}

/** The judgment of an assertion that held. */
export const PASS: AssertionJudgment = { mark: 'pass' };

/** The judgment of an assertion that did not hold, with the reason. */
export function failed(reason: string): AssertionJudgment {
  return { mark: 'fail', reason };
}

/** A suite's judges of the assertions about a result, by element name. */
export type Judges<Test, Result> = Readonly<
  Record<string, (assertion: XmlElement, result: Result, test: Test) => AssertionJudgment>
>;

/** How much of a result or an assertion a failure's reason shows. */
const SHOWN_LENGTH = 300;

/** How much of a result is shown with its whitespace spelled out. */
const EXACT_SHOWN_LENGTH = 700;

/** A result as a failure's reason shows it: its start, or with EXACT_RESULTS set, more of it with its whitespace spelled out. */
export function shown(text: string): string {
  return process.env['EXACT_RESULTS'] === undefined
    ? text.slice(0, SHOWN_LENGTH)
    : JSON.stringify(text.slice(0, EXACT_SHOWN_LENGTH));
}

/** A failure whose reason starts with the message and shows what a result was and what was expected of it. */
export function differs(message: string, actual: string, expected: string): AssertionJudgment {
  return failed(`${message}: got ${shown(actual)} | want ${shown(expected)}`);
}

/** A string as an XPath literal. */
export function literal(text: string): string {
  return `'${text.replaceAll("'", "''")}'`;
}

/** The expressions over `$result` that judge an assertion by its effective boolean value, by element name, given its text. */
export const CHECKS: Readonly<Record<string, (text: string) => string>> = {
  assert: (text) => `(${text})`,
  // `eq` atomizes the result, so a node compares by its typed value, as the catalog defines assert-eq.
  'assert-eq': (text) =>
    `count($result) eq 1 and (let $expected := (${text}) return ($result eq $expected or ($result ne $result and $expected ne $expected)))`,
  'assert-deep-eq': (text) => `deep-equal($result, (${text}))`,
  'assert-permutation': (text) =>
    `let $expected := (${text}) return count($result) eq count($expected) and (every $item in ($result, $expected) satisfies count($result[deep-equal(., $item)]) eq count($expected[deep-equal(., $item)]))`,
  'assert-count': (text) => `count($result) eq ${text.trim()}`,
  'assert-type': (text) => `$result instance of ${text}`,
  'assert-empty': () => 'empty($result)',
  'assert-true': () => '$result instance of xs:boolean and $result',
  'assert-false': () => '$result instance of xs:boolean and not($result)',
};

/** Judges of the assertions that are check expressions, given what evaluates one over a result. */
export function checkJudges<Test, Result>(
  evaluate: (expression: string, result: Result, assertion: XmlElement) => boolean
): Judges<Test, Result> {
  return Object.fromEntries(
    Object.entries(CHECKS).map(([name, expressionOf]) => [
      name,
      (assertion, result) =>
        evaluate(expressionOf(assertion.text), result, assertion)
          ? PASS
          : failed(`${name} ${assertion.text.slice(0, SHOWN_LENGTH)}`),
    ])
  );
}

/** Judges a result's string value against the one asserted, both normalized as `normalize-space` says, or by the suite's default. */
export function judgeStringValue(
  { attributes, text }: XmlElement,
  actual: string,
  whitespace: 'normalize' | 'preserve'
): AssertionJudgment {
  const isNormalized = (attributes.get('normalize-space') ?? `${whitespace === 'normalize'}`) === 'true';
  const [got, want] = isNormalized ? [collapseWhitespace(actual), collapseWhitespace(text)] : [actual, text];
  return got === want ? PASS : differs('string value', actual, text);
}

/** The marks from best to worst: `any-of` has the judgment of its best child, `all-of` that of its worst. */
const BEST_FIRST: readonly AssertionJudgment['mark'][] = ['pass', 'wrong-error', 'not-run', 'fail'];

/** The first of the judgments with the earliest of the marks, or the fallback when there are none. */
function firstOf(
  marks: readonly AssertionJudgment['mark'][],
  judgments: readonly AssertionJudgment[],
  fallback: AssertionJudgment
): AssertionJudgment {
  const found = marks.map((mark) => judgments.find((judgment) => judgment.mark === mark));
  return found.find((judgment) => judgment !== undefined) ?? fallback;
}

/** Judges the error raised, if any, against the code an assertion names, `*` for any, an error of `errorKind`. */
export function judgeCode(
  assertion: XmlElement,
  raised: RaisedError | undefined,
  errorKind: string
): AssertionJudgment {
  const written = (assertion.attributes.get('code') ?? '*').replace(/^err:/, '');
  const code = expandedName(assertion, written);
  if (raised === undefined) return failed(`expected ${errorKind} ${code}, got a result`);
  if (code === '*' || code === raised.code || raised.suppressedCodes?.includes(code)) return PASS;
  return { mark: 'wrong-error', reason: `expected ${code}, got ${explained(raised)}` };
}

/** Judges one assertion element against a test's outcome; a judge that throws fails the assertion. */
export function judge<Test extends SuiteTest, Result extends SuiteResult>(
  assertion: XmlElement,
  outcome: Outcome<Result>,
  test: Test,
  judges: Judges<Test, Result>
): AssertionJudgment {
  const { name } = assertion;
  const judgeChildren = () => assertion.children.map((child) => judge(child, outcome, test, judges));
  if (name === 'any-of') return firstOf(BEST_FIRST, judgeChildren(), failed('any-of: no alternatives'));
  if (name === 'all-of') return firstOf(BEST_FIRST.toReversed(), judgeChildren(), PASS);
  if (name === 'not') {
    const [judgment = PASS] = judgeChildren();
    if (judgment.mark === 'not-run') return judgment;
    return judgment.mark === 'pass' ? failed('not: the assertion held') : PASS;
  }
  if (name === 'error')
    return judgeCode(assertion, outcome.kind === 'error' ? outcome : outcome.serializationError, name);
  const judgeResult = judges[name];
  if (judgeResult === undefined) return { mark: 'not-run', reason: `an assertion the runner cannot judge: ${name}` };
  if (outcome.kind === 'error') return failed(explained(outcome));
  try {
    return judgeResult(assertion, outcome, test);
  } catch (error) {
    return failed(`judging ${name}: ${messageOf(error)}`);
  }
}
