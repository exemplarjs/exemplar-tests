/** What a QT3 test's expressions are evaluated with, whatever the processor. */
import { pathToFileURL } from 'node:url';
import type { CollectionResource, XPathResources } from '@exemplarjs/adapters';
import { DEFAULT_NAMESPACES } from '@exemplarjs/xpath/internal';
import { literal } from '../test-sets/assertions.ts';
import type { XPathResult } from './assertions.ts';
import type { Qt3Test } from './catalog.ts';

/** The queries about any result, `$result`: its items as strings, and how the processor's own `serialize` writes it. */
export const RESULT_QUERIES = {
  stringValue: "string-join(for $item in $result return string($item), ' ')",
  xml: "serialize($result, map { 'method': 'xml', 'omit-xml-declaration': true() })",
  adaptive: "serialize($result, map { 'method': 'adaptive' })",
} as const;

/** The query that gives a check's effective boolean value, as `true` or `false`. */
export function booleanQuery(check: string): string {
  return `string(boolean(${check}))`;
}

/** A test's result as the judges read it, from what evaluates a query about it to a string. */
export function resultFrom(evaluateString: (query: string) => string): XPathResult {
  return {
    check: (expression) => evaluateString(booleanQuery(expression)) === 'true',
    stringValue: () => evaluateString(RESULT_QUERIES.stringValue),
    xml: () => evaluateString(RESULT_QUERIES.xml),
    adaptive: () => evaluateString(RESULT_QUERIES.adaptive),
  };
}

/** What an environment supplies by URI: its documents, by their URIs and files' URLs, its text resources and its collections. */
export function resourcesOf({ environment, testSetURI }: Qt3Test): XPathResources {
  /** A URI made absolute; the empty URI, of the default collection, as it is. */
  const absolute = (uri: string) => (uri === '' ? uri : new URL(uri, testSetURI).href);
  const documents = new Map<string, string>();
  for (const { file, uri } of environment.sources) {
    documents.set(pathToFileURL(file).href, file);
    if (uri !== undefined) documents.set(absolute(uri), file);
  }
  return {
    documents,
    texts: new Map(environment.resources.map((resource) => [absolute(resource.uri), resource])),
    collections: new Map<string, CollectionResource>(
      environment.collections.map((collection) => [absolute(collection.uri), collection])
    ),
  };
}

/** Whether a test runs in XPath 1.0 compatibility mode, as a dependency of it asks. */
export function needsCompatibilityMode(test: Qt3Test): boolean {
  return test.dependencies.some(
    ({ type, value, satisfied }) => type === 'feature' && value === 'xpath-1.0-compatibility' && satisfied
  );
}

/** A prefixed name in a string literal cast to `xs:QName`, which the processor resolves only as it runs. */
const QNAME_CAST = /xs:QName\(\s*(["'])(([^"':\s]+):[^"'\s]+)\1\s*\)/g;

/**
 * A check with each prefixed name it casts from a literal to `xs:QName` resolved here, by the namespaces the test's
 * environment declares and those XPath predeclares, so that judging does not lean on a processor resolving them at run time.
 */
export function withResolvedNames({ environment }: Qt3Test, check: string): string {
  return check.replaceAll(QNAME_CAST, (cast, _quote: string, name: string, prefix: string) => {
    const uri = environment.namespaces[prefix] ?? DEFAULT_NAMESPACES[prefix];
    return uri === undefined ? cast : `fn:QName(${literal(uri)}, ${literal(name)})`;
  });
}

/** An expression with the variables the environment declares, and any further ones, bound around it by `let`. */
export function withBindings(test: Qt3Test, expression: string, ...extraBindings: string[]): string {
  const bindings = [...test.environment.bindings, ...extraBindings];
  return bindings.length === 0 ? expression : `let ${bindings.join(', ')} return (${expression})`;
}

/** A test's static base URI: the one its environment gives, else its test set's; undefined when it has none. */
export function staticBaseOf({ environment, testSetURI }: Qt3Test): string | undefined {
  const { staticBaseURI = testSetURI } = environment;
  return staticBaseURI === '#UNDEFINED' ? undefined : staticBaseURI;
}
