import { trimWhitespace } from '@exemplarjs/xml/internal';
import { attempt } from '../records.ts';
import {
  type Judges,
  type SuiteResult,
  CHECKS,
  checkJudges,
  differs,
  judgeStringValue,
  literal,
  PASS,
} from '../test-sets/assertions.ts';
import { type SuiteTest, readText } from '../test-sets/catalog.ts';
import { xmlEqual } from '../xml-compare.ts';
import type { XmlElement } from '../xml-element.ts';

/** What a processor gave for a test, as the judges and the report query it; a query it cannot evaluate is an error. */
export interface XPathResult extends SuiteResult {
  /** The effective boolean value of an expression with `$result` bound to the test's result. */
  check(expression: string): boolean;
  /** The result's items as strings, joined by spaces. */
  stringValue(): string;
  /** The result written as XML. */
  xml(): string;
  /** The result as the adaptive method writes it. */
  adaptive(): string;
}

/** The XML an `assert-xml` asks for; the whitespace around it lays out the catalog, and is not part of the result. */
function expectedXml(assertion: XmlElement, { testSetURI }: Pick<SuiteTest, 'testSetURI'>): string {
  return trimWhitespace(readText(assertion, testSetURI));
}

/** The expression that tells whether the result is a tree `deep-equal` to some XML, however the processor writes it. */
function treeCheck(xml: string): string {
  return `let $nodes := function ($items) { $items ! (if (. instance of document-node()) then node() else .) }
    return deep-equal($nodes($result), $nodes(parse-xml-fragment(${literal(xml)})))`;
}

/** The check expressions an assertion and its children ask for, in the order they are written. */
export function checksIn(assertion: XmlElement, test: Pick<SuiteTest, 'testSetURI'>): string[] {
  const { name, text, children } = assertion;
  const own = name === 'assert-xml' ? treeCheck(expectedXml(assertion, test)) : CHECKS[name]?.(text);
  return [...(own === undefined ? [] : [own]), ...children.flatMap((child) => checksIn(child, test))];
}

/** What judges each assertion about a result, by element name; those about serialization are not judged. */
export const JUDGES: Judges<Pick<SuiteTest, 'testSetURI'>, XPathResult> = {
  ...checkJudges((expression, result) => result.check(expression)),
  'assert-xml': (assertion, result, test) => {
    const actual = result.xml();
    const expected = expectedXml(assertion, test);
    const ignorePrefixes = assertion.attributes.get('ignore-prefixes') === 'true';
    if (xmlEqual(actual, expected, { ignorePrefixes })) return PASS;
    // The suite takes either comparison, so that how a processor serializes is not what is judged.
    const isSameTree = attempt(() => result.check(treeCheck(expected))) === true;
    return isSameTree ? PASS : differs('xml', actual, expected);
  },
  'assert-string-value': (assertion, result) => judgeStringValue(assertion, result.stringValue(), 'preserve'),
};
