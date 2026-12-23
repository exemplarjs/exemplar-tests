import { describe, expect, it } from 'vitest';
import { notRunReason } from '../../../src/qt3/applicability.ts';
import { type Qt3Environment, readEnvironment } from '../../../src/qt3/catalog.ts';
import { EMPTY_ELEMENT } from '../../../src/xml-element.ts';

describe('notRunReason', () => {
  const noCapabilities = new Set<string>();
  const resourceCapabilities = new Set(['resource']);

  /** A test's expression with the environment it runs in, what is not given left empty. */
  const createTest = (environment: Partial<Qt3Environment>, expression = '1') => ({
    expression,
    testSetURI: 'file:///suite/set.xml',
    environment: { ...readEnvironment(EMPTY_ELEMENT, '/suite'), ...environment },
  });

  it('runs a test that reads resources and collections only with an adapter that reads them', () => {
    const resources = [{ file: '/suite/a.txt', uri: 'http://a/a.txt', encoding: undefined }];
    const resourceEnvironment = { resources };
    const textResourceTest = createTest(resourceEnvironment, 'unparsed-text("http://a/a.txt")');
    const collectionTest = createTest({ collections: [{ uri: '', files: [], query: undefined }] }, 'collection()');
    expect(notRunReason(textResourceTest, noCapabilities)).toBe('reads a text resource by URI');
    expect(notRunReason(collectionTest, noCapabilities)).toBe('reads a collection');
    expect(notRunReason(textResourceTest, resourceCapabilities)).toBeUndefined();
    expect(notRunReason(createTest(resourceEnvironment), noCapabilities)).toBeUndefined();
  });

  it('runs a test that names a standard collation, but none with the one the suite defines', () => {
    const standard = 'compare("a", "A", "http://www.w3.org/2005/xpath-functions/collation/codepoint")';
    expect(notRunReason(createTest({}, standard), noCapabilities)).toBeUndefined();
    const caseblind = 'compare("a", "A", "http://www.w3.org/2010/09/qt-fots-catalog/collation/caseblind")';
    expect(notRunReason(createTest({}, caseblind), resourceCapabilities)).toBe('environment declares collation');
  });

  it('runs a test that reads a document by URI only with an adapter that reads them', () => {
    const documentTest = createTest(
      { sources: [{ file: '/suite/a.xml', uri: 'http://a/a.xml', role: '.', validation: undefined }] },
      'doc("http://a/a.xml")'
    );
    expect(notRunReason(documentTest, noCapabilities)).toBe('reads a document by URI');
    expect(notRunReason(documentTest, resourceCapabilities)).toBeUndefined();
  });

  it('runs no test whose environment declares what the adapter does not set up, such as a decimal format', () => {
    const decimalFormatTest = createTest({ otherDeclarations: ['decimal-format'] });
    expect(notRunReason(decimalFormatTest, resourceCapabilities)).toBe('environment declares decimal-format');
  });
});
