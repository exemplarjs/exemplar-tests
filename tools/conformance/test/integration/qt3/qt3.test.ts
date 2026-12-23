import { describe, it } from 'vitest';
import {
  type ExpectedRecord,
  type ExpectedRecords,
  SUITE_TIMEOUT,
  expectRecords,
  stringStartingWith,
} from '../../helpers/records.ts';

/** What exemplar gives, synchronously and asynchronously: every mark, and tests that read resources, collections, documents and the environment. */
const EXEMPLAR_RECORDS: Record<string, ExpectedRecord> = {
  'fn-absint1args-1': { mark: 'pass' },
  'fn-collection-4': { mark: 'pass' },
  'fn-uri-collection-1': { mark: 'pass' },
  'fn-unparsed-text-001': { mark: 'pass' },
  'K2-SeqDocFunc-14': { mark: 'pass' },
  'environment-variable-001': { mark: 'pass' },
  'K-ContextImplicitTimezoneFunc-1': { mark: 'pass' },
  'fn-transform-1': { mark: 'pass' },
  'fn-absint1args-1-dyn': { mark: 'not-applicable', reason: 'XQuery or another XPath version only' },
  'fn-transform-err-14': { mark: 'not-applicable', reason: 'for a processor without feature:fn-transform-XSLT30' },
  'compare-010': { mark: 'not-run', reason: 'environment declares collation' },
  'serialize-xml-001': { mark: 'not-run', reason: 'environment declares schema' },
  'fn-load-xquery-module-001': {
    mark: 'unsupported',
    needs: stringStartingWith('needs feature:fn-load-xquery-module'),
  },
  // Listed in disputed-tests.json, which the run applies; the records themselves only fail.
  'fn-function-lookup-761': {
    mark: 'fail',
    label: 'Wrong error',
    reason: stringStartingWith('expected FOQM0006, got XPTY0004'),
  },
  'fn-lower-case-19': { mark: 'fail' },
};

/** What each processor gives for tests that between them have every mark it gives, and that it is run as the tests ask. */
const EXPECTED_RECORDS: ExpectedRecords = {
  exemplar: EXEMPLAR_RECORDS,
  'exemplar-async': EXEMPLAR_RECORDS,
  'saxon-he': {
    'K2-SeqExprCast-210': { mark: 'pass' },
    'K-CodepointToStringFunc-8a': { mark: 'pass' },
    'default-language-006': { mark: 'pass' },
    'analyzeString-020': { mark: 'unsupported' },
    'K-SeqDeepEqualFunc-3': {
      mark: 'fail',
      label: 'Wrong error',
      reason: stringStartingWith('expected XPST0017, got XPTY0004'),
    },
  },
  'saxon-js-2': {
    // A result is compared as a tree, not as the processor writes it, and has the memory the Java processors have.
    'analyzeString-001': { mark: 'pass' },
    'RangeExpr-409c': { mark: 'pass' },
    'fn-collection-4': { mark: 'not-run', reason: 'reads a collection' },
    'analyzeString-020': { mark: 'unsupported', reason: stringStartingWith('XPST0003') },
    'analyzeString-008': { mark: 'fail' },
    // Its assertion casts a prefixed string to xs:QName, which Saxon-JS cannot resolve at run time.
    'function-item-8': { mark: 'pass' },
  },
};

describe('QT3, run as XPath 3.1', () => {
  it.each(Object.entries(EXPECTED_RECORDS))(
    'records the expected mark for each test %s runs',
    (processor, expected) => expectRecords('qt3', processor, expected),
    SUITE_TIMEOUT
  );
});
