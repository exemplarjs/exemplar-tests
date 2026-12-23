/**
 * Runs an XSLT test with Saxon-JS through `fn:transform`, the standard function: Saxon-JS compiles
 * the stylesheet and reads the source document itself, from the locations the test names.
 */
import { loadSaxonJs } from '@exemplarjs/adapters';
import { type AtomicType, XS, XS_NAMESPACE } from '@exemplarjs/xdm';
import type { Runner } from '../suite.ts';
import { literal, NO_CODE, type Outcome, type RaisedError, toRaisedError } from '../test-sets/assertions.ts';
import { restartTimeLimit } from '../workers.ts';
import type { TestParam, XsltTest } from './catalog.ts';
import { type ForeignResult, resultOf } from './foreign.ts';
import { isSerializationError, type XsltResult } from './result.ts';

/** The prefixes the expressions built here use. */
const NAMESPACES = { xs: XS_NAMESPACE, map: 'http://www.w3.org/2005/xpath-functions/map' } as const;

/** The key of the principal result in what `fn:transform` gives, when the run has no base output URI. */
const PRINCIPAL_RESULT_KEY = 'output';

/** How a result is asked for: as trees, as the sequence the stylesheet gives, or as the stylesheet serializes it. */
type Delivery = 'document' | 'raw' | 'serialized';

/** A name the catalog writes as `Q{uri}local` or `local`, as an expression that gives the QName. */
function qname(name: string): string {
  const [, uri = '', local = name] = /^Q\{([^}]*)\}(.*)$/.exec(name) ?? [];
  return `QName(${literal(uri)}, ${literal(local)})`;
}

/** An XPath map constructor, from its keys and the expressions of its values; an entry without a value is left out. */
function mapOf(entries: readonly (readonly [key: string, value: string | undefined])[]): string {
  const written = entries.flatMap(([key, value]) => (value === undefined ? [] : [`${key}: ${value}`]));
  return `map { ${written.join(', ')} }`;
}

/** Parameters as a map from names to the values their expressions give. */
function parameterMap(params: readonly TestParam[]): string {
  return mapOf(params.map(({ name, select }) => [qname(name), `(${select})`]));
}

/** The expression that gives a test's source: read from its file, made by an expression, or parsed from the text the catalog holds. */
function sourceExpressionOf({ source }: XsltTest): string | undefined {
  if (source === undefined) return undefined;
  if (source.file !== undefined) return `doc(${literal(source.file)})`;
  if (source.expression !== undefined) return `(${source.expression})`;
  return `parse-xml(${literal(source.content ?? '')})`;
}

/** What a run starts with: a function, a template, or the source or what is selected within it. */
function startOf(test: XsltTest): Record<string, string | undefined> {
  const { initialFunction, initialTemplate, selection } = test;
  if (initialFunction !== undefined) {
    const args = initialFunction.args.map((argument) => `(${argument})`).join(', ');
    return { 'initial-function': qname(initialFunction.name), 'function-params': `[${args}]` };
  }
  const source = sourceExpressionOf(test);
  const template = { 'initial-template': initialTemplate && qname(initialTemplate) };
  if (selection === undefined) return { ...template, 'source-node': source };
  const selected = source === undefined ? `(${selection})` : `${source}!(${selection})`;
  return {
    ...template,
    'initial-match-selection': selected,
    'global-context-item': test.selectsGlobalContext ? `(${selected})[1]` : source,
  };
}

/** A collection member as `fn:transform` takes it: its document, or with a fragment the element of that ID. */
function memberOf(uri: string): string {
  const [file = '', id] = uri.split('#');
  const document = `doc(${literal(file)})`;
  return id === undefined ? document : `${document}/id(${literal(id)})`;
}

/** The expression that gives the mode a run starts in, left out when it is the one it starts in anyway. */
function modeOf(mode: string | undefined): string | undefined {
  if (mode === undefined || mode === '#default') return undefined;
  return mode === '#unnamed' ? literal(mode) : qname(mode);
}

/** The options `fn:transform` is given for a test, as a map constructor. */
function optionsOf(test: XsltTest, delivery: Delivery): string {
  const { initialMode, baseOutputURI } = test;
  const collections = Object.entries(test.collections).map(
    ([uri, members]) => [literal(uri), `(${members.map((member) => memberOf(member)).join(', ')})`] as const
  );
  const options = {
    'stylesheet-location': literal(test.stylesheet ?? ''),
    'delivery-format': literal(delivery),
    'enable-assertions': `${test.enableAssertions}()`,
    'enable-messages': 'true()',
    'static-params': parameterMap(test.staticParams),
    // A static parameter that is required must be among the stylesheet's parameters too.
    'stylesheet-params': parameterMap([...test.staticParams, ...test.params]),
    'template-params': parameterMap(test.templateParams),
    'tunnel-params': parameterMap(test.tunnelParams),
    ...startOf(test),
    'initial-mode': modeOf(initialMode),
    'base-output-uri': baseOutputURI && literal(baseOutputURI),
    collections: collections.length > 0 ? mapOf(collections) : undefined,
  };
  return mapOf(Object.entries(options).map(([name, value]) => [literal(name), value]));
}

/** The atomic types an item is tried against, each after those derived from it. */
const ATOMIC_TYPES = Object.values<AtomicType>(XS)
  .filter((type) => !type.abstract)
  .toReversed();

/** An expression that names the type of an atomic item, `$item`. */
const TYPE_NAME = ATOMIC_TYPES.map((type) => `if ($item instance of ${type}) then '${type}' else`).join(' ');

/** An expression that describes an item of a raw result, as a `ForeignItem`. */
const ITEM_AS_MAP = `
  if ($item instance of document-node()) then map { 'kind': 'document', 'value': serialize($item, $xml) }
  else if ($item instance of attribute() or $item instance of namespace-node() or $item instance of function(*))
  then map { 'kind': 'other', 'value': '' }
  else if ($item instance of node()) then map { 'kind': 'node', 'value': serialize($item, $xml) }
  else map { 'kind': 'atomic', 'value': string($item), 'type': ${TYPE_NAME} 'xs:string' }`;

/** A stylesheet that writes a document as it is, `xmlns=""` included, which Saxon-JS's `serialize` leaves out. */
const IDENTITY = `<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">
  <xsl:output method="xml" omit-xml-declaration="yes"/>
  <xsl:template match="/"><xsl:copy-of select="."/></xsl:template>
</xsl:stylesheet>`;

/** The expressions that give one of a run's results as a string, `$result`, by how it was delivered. */
const RESULT_AS_STRING = {
  document: `if (empty($result)) then '' else transform(map { 'stylesheet-text': ${literal(IDENTITY)}, 'source-node': $result, 'delivery-format': 'serialized' })?output`,
  serialized: 'string($result)',
} as const;

/** What an expression below gives, as JSON: the items of a raw result, or each result by its key, and the messages. */
interface DeliveryResult {
  readonly items?: ForeignResult['items'];
  readonly results: Readonly<Record<string, string>>;
  readonly messages: readonly string[];
}

/** The expression that runs a test and gives what it delivered as JSON. */
function expressionOf(test: XsltTest, delivery: Delivery): string {
  const delivered =
    delivery === 'raw'
      ? `map { 'items': array { for $item in $all(${literal(test.baseOutputURI ?? PRINCIPAL_RESULT_KEY)}) return (${ITEM_AS_MAP}) } }`
      : `map {
          'results': map:merge(map:for-each(map:remove($all, 'messages'), function ($key, $result) { map { string($key): ${RESULT_AS_STRING[delivery]} } })),
          'messages': array { for $message in $all?messages?* return serialize($message, $xml) }
        }`;
  return `let $xml := map { 'method': 'xml', 'omit-xml-declaration': true() }, $all := transform(${optionsOf(test, delivery)})
    return serialize(${delivered}, map { 'method': 'json' })`;
}

/** An error Saxon-JS threw, as an outcome holds it. */
function saxonErrorOf(error: unknown): RaisedError {
  const { code, message } = toRaisedError(error);
  // Saxon-JS writes some standard codes in no namespace; a code of its own in no namespace keeps `Q{}`.
  return { code: code.replace(/^Q\{\}(?=(?:XT|XP|XQ|FO|SE)[A-Z]{2}\d{4}$)/, ''), message };
}

/** The code of Saxon-JS's internal errors. */
const INTERNAL_ERROR = 'SXJS0004';

/** What a run that delivered nothing gave. */
const EMPTY_DELIVERY_RESULT: DeliveryResult = { results: {}, messages: [] };

/** Runs a test's stylesheet one way and gives what it delivered, or the error it raised. */
function deliver(test: XsltTest, delivery: Delivery): DeliveryResult & { readonly error?: RaisedError } {
  try {
    const options = { namespaceContext: NAMESPACES, staticBaseURI: test.testSetURI };
    const json = loadSaxonJs().XPath.evaluate(expressionOf(test, delivery), null, options);
    return { ...EMPTY_DELIVERY_RESULT, ...(JSON.parse(String(json)) as DeliveryResult) };
  } catch (error) {
    return { ...EMPTY_DELIVERY_RESULT, error: saxonErrorOf(error) };
  }
}

/** Runs tests with Saxon-JS. */
export const saxonJsRunner: Runner<XsltTest, Outcome<XsltResult>> = {
  notRunReason: ({ collections }) =>
    '' in collections ? 'fn:transform gives the stylesheet no default collection' : undefined,
  run(test): Outcome<XsltResult> {
    if (test.stylesheet === undefined)
      return { kind: 'error', code: NO_CODE, message: 'The test names no stylesheet for the driver to give Saxon-JS' };
    const constructed = deliver(test, test.isRawResult ? 'raw' : 'document');
    // An error in writing the result out here, not in making it, leaves it to the serialization to judge.
    const isDeferredToSerialization = (code: string) =>
      isSerializationError(code) || (test.isRawResult && code === INTERNAL_ERROR);
    if (constructed.error !== undefined && !isDeferredToSerialization(constructed.error.code))
      return { kind: 'error', ...constructed.error };
    /** Runs the stylesheet again, with the time limit to itself. */
    const rerun = (delivery: Delivery) => {
      restartTimeLimit();
      return deliver(test, delivery);
    };
    const trees = test.isRawResult ? rerun('document') : constructed;
    const { results, error } = rerun('serialized');
    if (error !== undefined && !isSerializationError(error.code)) return { kind: 'error', ...error };
    const foreignDocumentOf = (key: string) => ({ xml: trees.results[key] ?? '', serialized: results[key] ?? '' });
    const { [test.baseOutputURI ?? PRINCIPAL_RESULT_KEY]: _principal, ...others } = { ...trees.results, ...results };
    const result = resultOf({
      ...foreignDocumentOf(test.baseOutputURI ?? PRINCIPAL_RESULT_KEY),
      secondary: Object.fromEntries(Object.keys(others).map((uri) => [uri, foreignDocumentOf(uri)])),
      messages: trees.messages,
      items: constructed.items,
      serializationError: error,
    });
    return { kind: 'value', ...result };
  },
};
