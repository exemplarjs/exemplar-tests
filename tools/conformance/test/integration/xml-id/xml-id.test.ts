import { describe, it } from 'vitest';
import { type ExpectedRecords, SUITE_TIMEOUT, expectRecords, stringStartingWith } from '../../helpers/records.ts';

/** What each processor gives for tests that between them have every mark it gives. */
const EXPECTED_RECORDS: ExpectedRecords = {
  exemplar: {
    normal_001: { mark: 'pass' },
    declar_001: { mark: 'pass' },
    baddcl_002: { mark: 'unsupported', reason: 'reported no xml:id error', needs: stringStartingWith('needs schema') },
  },
  jdk: {
    declar_001: { mark: 'pass' },
    declar_002: { mark: 'pass' },
    normal_001: { mark: 'unsupported', reason: 'expected the IDs [te st]', needs: stringStartingWith('needs xml:id') },
  },
};

describe('the xml:id suite', () => {
  it.each(Object.entries(EXPECTED_RECORDS))(
    'records the expected mark for each test %s runs',
    (processor, expected) => expectRecords('xml-id', processor, expected),
    SUITE_TIMEOUT
  );
});
