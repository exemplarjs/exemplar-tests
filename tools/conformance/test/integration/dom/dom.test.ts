import { describe, it } from 'vitest';
import { type ExpectedRecords, SUITE_TIMEOUT, expectRecords, stringStartingWith } from '../../helpers/records.ts';

/** What each processor gives for tests that between them have every mark it gives. */
const EXPECTED_RECORDS: ExpectedRecords = {
  exemplar: {
    attrcreatedocumentfragment: { mark: 'pass' },
    attrsetvaluenomodificationallowederr: { mark: 'pass' },
    attrgetschematypeinfo03: { mark: 'unsupported', needs: stringStartingWith('needs schemaValidating') },
    // Disputed, which the run marks when it reads the results.
    canonicalform06: { mark: 'fail', reason: stringStartingWith('xml10InvalidName') },
  },
  jdk: {
    attrcreatedocumentfragment: { mark: 'pass' },
    attrremovechild1: { mark: 'pass' },
    attrsetvaluenomodificationallowederr: { mark: 'fail', reason: stringStartingWith('genderFirstGrandchildNotNull') },
  },
};

describe('the DOM suite', () => {
  it.each(Object.entries(EXPECTED_RECORDS))(
    'records the expected mark for each test %s runs',
    (processor, expected) => expectRecords('dom', processor, expected),
    SUITE_TIMEOUT
  );
});
