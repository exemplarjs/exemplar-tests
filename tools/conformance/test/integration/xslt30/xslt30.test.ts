import { describe, expect, it } from 'vitest';
import { claimsOf } from '../../../src/claims.ts';
import { suiteRoot } from '../../../src/suites.ts';
import type { XsltTest } from '../../../src/xslt30/catalog.ts';
import { suite } from '../../../src/xslt30/collect.ts';
import {
  type ExpectedRecord,
  type ExpectedRecords,
  SUITE_TIMEOUT,
  expectRecords,
  collectRecords,
  stringStartingWith,
} from '../../helpers/records.ts';

/** Tests that ask a processor for every way of starting a transform and every kind of result, which each processor passes. */
const RUN_AS_ASKED: Record<string, ExpectedRecord> = {
  // A compiler's every error counts, and results keep their base URIs.
  'static-017': { mark: 'pass' },
  'result-document-0102': { mark: 'pass' },
  // Static parameters and the unnamed mode are given, and a result is asked for in every form it has.
  'static-004': { mark: 'pass' },
  'mode-1702': { mark: 'pass' },
  'character-map-026': { mark: 'pass' },
  'current-output-uri-007': { mark: 'pass' },
  'initial-function-001': { mark: 'pass' },
  'initial-function-100g': { mark: 'pass' },
};

/** What exemplar gives, synchronously and asynchronously. */
const EXEMPLAR_RECORDS: Record<string, ExpectedRecord> = {
  ...RUN_AS_ASKED,
  'transform-005': { mark: 'pass' },
  'use-package-001': { mark: 'pass' },
  'collection-001': { mark: 'pass' },
  'merge-001': { mark: 'pass' },
  'evaluate-001': { mark: 'pass' },
  'accumulator-001': { mark: 'pass' },
  'as-0106a': { mark: 'not-applicable', reason: stringStartingWith('for a processor without year_component_values') },
  'as-0142': { mark: 'unsupported', needs: stringStartingWith('needs built_in_derived_types; needs schema_aware') },
  'xml-to-json-D015': { mark: 'unsupported', needs: stringStartingWith('needs XML_1.1') },
  // Listed in disputed-tests.json, which the run applies; the records themselves only fail.
  'accumulator-038': {
    mark: 'fail',
    label: 'Wrong error',
    reason: stringStartingWith('expected XPTY0004, got XTDE0040'),
  },
};

/** What each processor gives for tests that between them have every mark it gives. */
const EXPECTED_RECORDS: ExpectedRecords = {
  exemplar: EXEMPLAR_RECORDS,
  'exemplar-async': EXEMPLAR_RECORDS,
  'saxon-he': {
    ...RUN_AS_ASKED,
    // Packages reach fn:transform, and versions are set.
    'transform-005': { mark: 'pass' },
    'xml-to-json-D015': { mark: 'pass' },
    'as-0142': { mark: 'unsupported', needs: stringStartingWith('needs built_in_derived_types') },
    'static-013c': {
      mark: 'fail',
      label: 'Wrong error',
      reason: stringStartingWith('expected XTTE0590, got XPTY0004'),
    },
    'static-032': { mark: 'fail', reason: stringStartingWith('assert /result/@kinds') },
  },
  'saxon-js-2': {
    ...RUN_AS_ASKED,
    'doe-0402': { mark: 'not-applicable', reason: 'for a processor without disabling_output_escaping' },
    'collection-001': { mark: 'not-run', reason: 'fn:transform gives the stylesheet no default collection' },
    'as-0106': { mark: 'unsupported', reason: stringStartingWith('FODT0001') },
    'transform-005': { mark: 'unsupported' },
    'static-013': { mark: 'fail', label: 'Wrong error', reason: stringStartingWith('expected XTDE0050, got XPTY0004') },
    'doe-0190': { mark: 'fail', reason: stringStartingWith('serialized: got') },
    'base-uri-052': { mark: 'unsupported', needs: 'needs xinclude: Saxon-JS reads its source without XInclude' },
  },
};

describe('the XSLT 3.0 suite', () => {
  it.each(Object.entries(EXPECTED_RECORDS))(
    'records the expected mark for each test %s runs',
    (processor, expected) => expectRecords('xslt30', processor, expected),
    SUITE_TIMEOUT
  );

  it(
    'gives the same records in workers as in one thread',
    async () => {
      const names = ['as-0101', 'as-0142', 'accumulator-038'];
      const inThread = await collectRecords('xslt30', 'exemplar', names);
      expect(await collectRecords('xslt30', 'exemplar', names, 'workers')).toEqual(inThread);
    },
    SUITE_TIMEOUT
  );

  it('gives Saxon-HE the packages of the test it runs, and of none before it', async () => {
    const test = suite.readTests(await suiteRoot('xslt30')).find(({ name }) => name === 'use-package-001');
    const tests = [test as XsltTest, { ...(test as XsltTest), packages: [] }];
    const run = { processor: 'saxon-he', claims: claimsOf('saxon-he', 'xslt30'), root: '' };
    const runner = suite.runnerFactories['saxon-he']?.(run, tests);
    expect(runner?.run(tests[0] as XsltTest)).toMatchObject({ kind: 'value' });
    expect(runner?.run(tests[1] as XsltTest)).toMatchObject({ kind: 'error', code: 'XTSE3000' });
  });
});
