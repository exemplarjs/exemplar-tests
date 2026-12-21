import { describe, it } from 'vitest';
import {
  type ExpectedRecord,
  type ExpectedRecords,
  SUITE_TIMEOUT,
  expectRecords,
  stringStartingWith,
} from '../../helpers/records.ts';

/** A test whose result no canonical form can hold, which neither processor runs. */
const NOT_APPLICABLE: ExpectedRecord = {
  mark: 'not-applicable',
  reason: stringStartingWith('The result keeps an entity reference unexpanded'),
};

/** What each processor gives for tests that between them have every mark it gives. */
const EXPECTED_RECORDS: ExpectedRecords = {
  exemplar: {
    'imaq-include-xml-01': { mark: 'pass' },
    'imaq-pex6-04': { mark: 'pass' },
    'imaq-include-xml-03': { mark: 'unsupported', needs: stringStartingWith('needs xpointer-scheme') },
    // Listed in disputed-tests.json, which the run applies; the record itself only fails.
    'Nist-include-21': { mark: 'fail', reason: stringStartingWith('rejected: XINCLUDE_DECLARATION') },
    'Nist-include-48': NOT_APPLICABLE,
  },
  jdk: {
    'imaq-include-xml-01': { mark: 'pass' },
    'imaq-include-xml-03': { mark: 'unsupported', needs: stringStartingWith('needs xpointer-scheme') },
    'imaq-pex6-04': { mark: 'fail', reason: 'the result differs from the expected result' },
    'Nist-include-48': NOT_APPLICABLE,
  },
};

describe('the XInclude suite', () => {
  it.each(Object.entries(EXPECTED_RECORDS))(
    'records the expected mark for each test %s runs',
    (processor, expected) => expectRecords('xinclude', processor, expected),
    SUITE_TIMEOUT
  );
});
