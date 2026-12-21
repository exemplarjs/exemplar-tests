import { describe, expect, it } from 'vitest';
import type { Configuration, Outcome } from '@exemplarjs/adapters';
import type { TestType, XmltsTest, Entities } from '../../../src/xmlts/catalog.ts';
import { failureReason, outputMatches } from '../../../src/xmlts/verdict.ts';

/** What a catalog entry leaves out. */
const ABSENT = { version: undefined, editions: undefined, expectedOutput: undefined, hasDoctype: undefined };

/** A catalog entry with the given type and entities. */
function xmltsTest(type: TestType, entities: Entities = 'none'): XmltsTest {
  return {
    ...ABSENT,
    id: 't',
    type,
    entities,
    recommendation: 'XML1.0',
    namespaceAware: true,
    sections: '',
    path: '/t.xml',
  };
}

const accepted = (validityErrors = 0) => ({ accepted: true as const, canonical: '<doc></doc>', validityErrors });
const rejected: Outcome = { accepted: false, message: 'bad' };

describe('the verdict on a test', () => {
  it.each<[TestType, Entities, Configuration, Outcome, boolean]>([
    ['valid', 'none', 'standalone', accepted(), true],
    ['valid', 'none', 'standalone', rejected, false],
    ['valid', 'none', 'validating', accepted(1), false],
    ['invalid', 'none', 'external', accepted(), true],
    ['invalid', 'none', 'validating', accepted(), false],
    ['invalid', 'none', 'validating', accepted(2), true],
    ['not-wf', 'none', 'standalone', rejected, true],
    ['not-wf', 'none', 'standalone', accepted(), false],
    ['not-wf', 'general', 'standalone', accepted(), true],
    ['not-wf', 'general', 'external', accepted(), false],
    ['error', 'none', 'validating', accepted(), true],
    ['error', 'none', 'validating', rejected, true],
  ])('%s with entities %s under %s', (type, entities, configuration, outcome, pass) => {
    expect(failureReason(xmltsTest(type, entities), configuration, outcome) === undefined).toBe(pass);
  });

  it('compares output in the second form, except under standalone when entities are needed', () => {
    expect(outputMatches(xmltsTest('valid'), 'standalone', accepted(), '<a></a>')).toBe(false);
    expect(outputMatches(xmltsTest('valid', 'general'), 'standalone', accepted(), '<a></a>')).toBeUndefined();
    expect(outputMatches(xmltsTest('valid', 'general'), 'external', accepted(), '<doc></doc>')).toBe(true);
    expect(failureReason(xmltsTest('valid'), 'standalone', accepted(), { matched: false })).toBeDefined();
  });

  it('requires a full location on rejections when asked', () => {
    const located: Outcome = { ...rejected, code: 'WF', line: 1, column: 2, systemId: 'file:///t.xml' };
    expect(failureReason(xmltsTest('not-wf'), 'standalone', rejected, { requireLocation: true })).toBeDefined();
    expect(failureReason(xmltsTest('not-wf'), 'standalone', located, { requireLocation: true })).toBeUndefined();
  });

  it.each<[string, boolean, string, readonly string[] | undefined, boolean]>([
    ['3.3.2', true, 'XML1.0', ['VC_FIXED_DEFAULT'], true],
    ['[60]', true, 'XML1.0', ['VC_FIXED_DEFAULT'], true],
    ['3.1', true, 'XML1.0', ['VC_FIXED_DEFAULT'], false],
    ['3.1', true, 'XML1.0', ['VC_ELEMENT_VALID', 'VC_ATTRIBUTE_TYPE'], true],
    ['3.1', false, 'XML1.0', ['VC_ROOT_ELEMENT'], true],
    ['3.1', false, 'XML1.0', ['VC_ATTRIBUTE_TYPE'], false],
    ['E06', true, 'XML1.0-errata2e', ['VC_ELEMENT_VALID'], true],
    ['3', true, 'NS1.0', ['VC_NAMESPACE_COLON'], true],
    ['3.1', true, 'XML1.0', undefined, true],
  ])(
    'an invalid test of %s (DOCTYPE %s, %s) reporting %j passes: %s',
    (sections, hasDoctype, recommendation, codes, pass) => {
      const invalid: XmltsTest = { ...xmltsTest('invalid'), sections, hasDoctype, recommendation };
      const outcome: Outcome = { ...accepted(1), ...(codes !== undefined && { validityCodes: codes }) };
      expect(failureReason(invalid, 'validating', outcome) === undefined).toBe(pass);
    }
  );
});
