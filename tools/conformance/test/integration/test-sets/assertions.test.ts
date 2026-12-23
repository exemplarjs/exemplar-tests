import { describe, expect, it } from 'vitest';
import { judge } from '../../../src/test-sets/assertions.ts';
import type { SuiteTest } from '../../../src/test-sets/catalog.ts';
import { type XmlElement, EMPTY_ELEMENT } from '../../../src/xml-element.ts';

/** Creates an assertion element of a name, with its children. */
const createAssertion = (name: string, ...children: XmlElement[]): XmlElement => ({ ...EMPTY_ELEMENT, name, children });

/** A test, whose fields no assertion here reads. */
const TEST: SuiteTest = {
  name: 'test',
  testSet: 'set',
  category: 'fn',
  testSetURI: 'file:///suite/fn/set.xml',
  dependencies: [],
  result: EMPTY_ELEMENT,
};

describe('judge', () => {
  /** The mark of an assertion about a test that raised an error, by a suite that judges nothing itself. */
  const markOnError = (asserted: XmlElement) =>
    judge(asserted, { kind: 'error', code: 'XPTY0004', message: 'raised' }, TEST, {}).mark;

  it('does not run an assertion it cannot judge, even when the test raised an error', () => {
    const unknownAssertion = createAssertion('unknown');
    expect(markOnError(unknownAssertion)).toBe('not-run');
    expect(markOnError(createAssertion('not', unknownAssertion))).toBe('not-run');
  });

  it('passes the code raised or one it suppressed, and reports any other code as a wrong error', () => {
    const raised = { kind: 'error', code: 'XTSE0020', message: 'first', suppressedCodes: ['XTSE0090'] } as const;
    const judged = (code: string) =>
      judge({ ...createAssertion('error'), attributes: new Map([['code', code]]) }, raised, TEST, {});
    expect(judged('XTSE0090').mark).toBe('pass');
    expect(judged('XTSE0010')).toEqual({ mark: 'wrong-error', reason: 'expected XTSE0010, got XTSE0020: first' });
  });

  it('fails an empty any-of and passes an empty all-of', () => {
    expect(markOnError(createAssertion('any-of'))).toBe('fail');
    expect(markOnError(createAssertion('all-of'))).toBe('pass');
  });
});
