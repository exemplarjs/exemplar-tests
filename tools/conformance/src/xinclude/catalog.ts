import path from 'node:path';
import { type XmlElement, attribute, childNamed, childrenNamed, readXmlElement } from '../xml-element.ts';

/** Tests that negotiate content with a live server, which the runner does not reach: it reads only the suite's files. */
const NETWORK_TESTS: ReadonlySet<string> = new Set(['harold-87', 'harold-88', 'harold-89', 'harold-90']);

/** Why the suite rules a test out for every processor: it reaches a server, or its result cannot be compared. */
export function exclusionReason(test: XIncludeTest): string | undefined {
  if (NETWORK_TESTS.has(test.id)) return 'It negotiates content with a live server';
  if (!test.features.includes('unexpanded-entities')) return undefined;
  return 'The result keeps an entity reference unexpanded, which no canonical form holds, so it cannot be compared';
}

/** One test of the XInclude Test Suite. */
export type XIncludeTest = ReturnType<typeof readTest>;

/** A testcase element as a test; paths resolve against its collection's base directory. */
function readTest(testcase: XmlElement, base: string) {
  const output = childNamed(testcase, 'output')?.text.trim();
  return {
    id: attribute(testcase, 'id'),
    type: attribute(testcase, 'type') === 'error' ? 'error' : 'success',
    /** What the test needs beyond XInclude itself, such as `xpointer-scheme`. */
    features: attribute(testcase, 'features').split(/\s+/).filter(Boolean),
    path: path.join(base, attribute(testcase, 'href')),
    /** The expected result, for a success test. */
    expectedOutput: output && path.resolve(base, output),
  };
}

/** Reads every test of the suite fetched to `root`, the folder holding `testdescr.xml`. */
export function readXIncludeTests(root: string): XIncludeTest[] {
  return childrenNamed(readXmlElement(path.join(root, 'testdescr.xml')), 'testcases').flatMap((testcases) => {
    const base = path.join(root, attribute(testcases, 'basedir'));
    return childrenNamed(testcases, 'testcase').map((testcase) => readTest(testcase, base));
  });
}
