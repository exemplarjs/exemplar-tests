import path from 'node:path';
import {
  type XmlElement,
  EMPTY_ELEMENT,
  attribute,
  childNamed,
  childrenNamed,
  readXmlElement,
} from '../xml-element.ts';

/** One test of the xml:id Test Suite. */
export type XmlIdTest = ReturnType<typeof readTest>;

/** A test-case element as a test. */
function readTest(testCase: XmlElement, root: string) {
  const scenario = childNamed(testCase, 'scenario') ?? EMPTY_ELEMENT;
  const [folder = '', file = ''] = [childNamed(testCase, 'file-path'), childNamed(scenario, 'input-file')].map(
    (named) => named?.text.trim()
  );
  return {
    id: attribute(testCase, 'id'),
    category: attribute(testCase, 'category'),
    /** What the test needs: xml:id itself, and what its ID declarations need, such as `schema`. */
    features: ['xml:id', attribute(testCase, 'feature')].filter(Boolean),
    path: path.join(root, folder, file),
    /** The values of the document's IDs, in document order. */
    ids: childrenNamed(scenario, 'id').map((id) => id.text),
  };
}

/** Reads every test of the suite fetched to `root`, the folder holding `test-suite.xml`. */
export function readXmlIdTests(root: string): XmlIdTest[] {
  const catalogs = childrenNamed(readXmlElement(path.join(root, 'test-suite.xml')), 'test-catalog');
  return catalogs.flatMap((catalog) => childrenNamed(catalog, 'test-case').map((testCase) => readTest(testCase, root)));
}
