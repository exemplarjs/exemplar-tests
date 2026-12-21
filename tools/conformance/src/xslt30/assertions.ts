import { type XdmNode, XdmValue } from '@exemplarjs/xdm';
import { trimWhitespace } from '@exemplarjs/xml/internal';
import { XPathCompiler } from '@exemplarjs/xpath';
import { XsltCompiler } from '@exemplarjs/xslt';
import {
  type Judges,
  type AssertionJudgment,
  checkJudges,
  differs,
  failed,
  judge,
  judgeCode,
  judgeStringValue,
  PASS,
  shown,
} from '../test-sets/assertions.ts';
import { readText } from '../test-sets/catalog.ts';
import { xmlEqual } from '../xml-compare.ts';
import type { XmlElement } from '../xml-element.ts';
import type { XsltTest } from './catalog.ts';
import { asXml, normalized, type XsltResult } from './result.ts';

/** A stylesheet that makes a document of the value it is given, which is how a message's content is asserted about. */
const AS_DOCUMENT = new XsltCompiler().compile({
  text: `<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">
    <xsl:param name="content"/>
    <xsl:template name="xsl:initial-template"><xsl:sequence select="$content"/></xsl:template>
  </xsl:stylesheet>`,
});

/** A value as a document, such as a message's content. */
export function toDocument(content: XdmValue): XdmNode {
  return AS_DOCUMENT.transformToDocument(undefined, { parameters: { content } });
}

/** Evaluates a check over a result, bound to `$result`, with the namespaces in scope where the catalog writes it. */
function evaluateCheck(assertion: XmlElement, expression: string, result: XsltResult, contextItem?: XdmNode): boolean {
  // The default namespace is no part of what an expression's names are resolved with.
  const { '': _default, ...namespaces } = Object.fromEntries(assertion.namespaces);
  const compiled = new XPathCompiler({ namespaces }).compile(expression, { variables: ['result'] });
  const value = result.value?.() ?? [result.document()];
  return compiled.evaluateBoolean(contextItem, { variables: { result: value } });
}

/** Whether a serialization is the one expected: the same text, or for the XML methods the same XML. */
function isSameSerialization(actual: string, expected: string, method: string): boolean {
  if (normalized(actual) === normalized(expected)) return true;
  return ['xml', 'xhtml'].includes(method) && xmlEqual(normalized(actual), normalized(expected));
}

/** Judges the assertion nested in an element against a result other than the test's principal one. */
function judgeNestedAssertion(assertion: XmlElement, result: XsltResult, test: XsltTest): AssertionJudgment {
  return judge(assertion.children[0] as XmlElement, { kind: 'value', ...result }, test, JUDGES);
}

/** Tests whose expected result has a prefix the processor invents, though they do not set ignore-prefixes; exceptions.md explains each. */
export const INVENTED_PREFIX_TESTS: ReadonlySet<string> = new Set([
  'attribute-0004',
  'namespace-2614',
  'namespace-alias-1903',
]);

/** What judges each assertion about a result, by element name. */
export const JUDGES: Judges<XsltTest, XsltResult> = {
  ...checkJudges((expression, result, assertion) => evaluateCheck(assertion, expression, result)),
  assert: (assertion, result) => {
    const document = result.document();
    if (evaluateCheck(assertion, assertion.text, result, document)) return PASS;
    return failed(`assert ${assertion.text} | got ${shown(asXml(document))}`);
  },
  'assert-xml': (assertion, result, test) => {
    // Neither an XML declaration on the expected result nor whitespace round the outermost element is compared.
    const expected = trimWhitespace(
      trimWhitespace(readText(assertion, test.testSetURI)).replace(/^<\?xml[^>]*\?>/, '')
    );
    // An assertion about XML 1.1 compares the tree as 1.1 writes it.
    const version = assertion.attributes.get('xml-version') === '1.1' ? '1.1' : '1.0';
    const actual = asXml(result.document(), version);
    const ignorePrefixes =
      assertion.attributes.get('ignore-prefixes') === 'true' || INVENTED_PREFIX_TESTS.has(test.name);
    // The expected results are often indented by hand, so whitespace between child elements may differ.
    const isSame = xmlEqual(trimWhitespace(actual), expected, { ignorePrefixes, version, ignoreLayout: true });
    return isSame ? PASS : differs('xml', actual, expected);
  },
  'assert-string-value': (assertion, result) => judgeStringValue(assertion, result.document().stringValue, 'normalize'),
  'serialization-matches': ({ attributes, text }, result) => {
    const actual = result.serialized();
    const flags = attributes.get('flags') ?? '';
    const pattern = flags.includes('x') ? text.replaceAll(/\s+/g, '') : text;
    const isMatch = new RegExp(pattern, `${flags.replaceAll('x', '')}u`).test(actual);
    return isMatch ? PASS : failed(`serialization: ${shown(actual)}`);
  },
  'assert-serialization': (assertion, result, test) => {
    // The file is in the encoding the assertion names, which Node knows as latin1 when it is ISO 8859-1.
    const isLatin1 = assertion.attributes.get('encoding')?.toUpperCase() === 'ISO-8859-1';
    const expected = readText(assertion, test.testSetURI, isLatin1 ? 'latin1' : 'utf8');
    const actual = result.serialized();
    const isSame = isSameSerialization(actual, expected, assertion.attributes.get('method') ?? 'xml');
    return isSame ? PASS : differs('serialized', actual, expected);
  },
  'assert-serialization-error': (assertion, result) =>
    judgeCode(assertion, result.serializationError, 'serialization error'),
  'assert-warning': () => PASS,
  'assert-message': (assertion, result, test) => {
    // The assertion holds of the messages together, or of any one of them.
    const together = XdmValue.from(result.messages.flatMap((message) => message.toArray()));
    let judgment = failed('no message');
    for (const content of [together, ...result.messages]) {
      judgment = judgeNestedAssertion(assertion, { ...result, document: () => toDocument(content) }, test);
      if (judgment.mark === 'pass') break;
    }
    return judgment;
  },
  'assert-result-document': (assertion, result, test) => {
    const written = assertion.attributes.get('uri') ?? '';
    // Without a base output URI the results keep the URIs the stylesheet wrote.
    const uri = test.baseOutputURI === undefined ? written : new URL(written, test.baseOutputURI).href;
    // A stylesheet may have written a longer URI, which ends with the path the assertion names.
    const longer = [...result.secondary.keys()].find((each) => each.endsWith(`/${written}`));
    const secondary = result.secondary.get(uri) ?? result.secondary.get(longer ?? uri);
    if (secondary === undefined) return failed(`no result document ${written}`);
    return judgeNestedAssertion(assertion, { ...result, ...secondary, serializationError: undefined }, test);
  },
};
