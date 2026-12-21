import path from 'node:path';
import type { XPathDecimalFormat } from '@exemplarjs/adapters';
import {
  type ImplicitDependencies,
  type SuiteTest,
  expandedName,
  readCatalog,
  readText,
} from '../test-sets/catalog.ts';
import { type XmlElement, attribute, childNamed, childrenNamed } from '../xml-element.ts';

/** The child elements an environment may have that the runner handles itself. */
const HANDLED_ELEMENTS = new Set([
  'source',
  'param',
  'namespace',
  'static-base-uri',
  'resource',
  'collection',
  'collation',
  'description',
  'created',
  'modified',
]);

/** A decimal format an environment declares, given the namespaces the environment declares. */
function readDecimalFormat(element: XmlElement, namespaces: Readonly<Record<string, string>>): XPathDecimalFormat {
  const { name, ...properties } = Object.fromEntries(element.attributes);
  if (name === undefined) return { properties };
  const declared = new Map([...Object.entries(namespaces), ...element.namespaces]);
  // A prefix declared nowhere is left for the compiler to refuse.
  return { name: expandedName({ ...element, namespaces: declared }, name), properties };
}

/** The static and dynamic context a test runs in. */
export type Qt3Environment = ReturnType<typeof readEnvironment>;

/** Reads an environment element; its files resolve against the directory of the file it sits in. */
export function readEnvironment(element: XmlElement, directory: string) {
  const fileOf = (child: XmlElement) => path.resolve(directory, attribute(child, 'file'));
  const namespaces = Object.fromEntries(
    childrenNamed(element, 'namespace').map((each) => [attribute(each, 'prefix'), attribute(each, 'uri')])
  );
  const declared = new Set(element.children.map((child) => child.name).filter((name) => !HANDLED_ELEMENTS.has(name)));
  return {
    /** The documents it supplies: as the context item (`.`), as a variable (`$name`), or by URI. */
    sources: childrenNamed(element, 'source').map((source) => ({
      file: fileOf(source),
      role: source.attributes.get('role'),
      uri: source.attributes.get('uri'),
      /** `strict` or `lax` when the document must be schema-validated. */
      validation: source.attributes.get('validation'),
    })),
    /** The variables it declares, each bound to its expression as a `let` clause writes it: `$name := (expression)`. */
    bindings: childrenNamed(element, 'param').map(
      (param) => `$${attribute(param, 'name')} := (${param.attributes.get('select') ?? '()'})`
    ),
    /** The text resources it supplies by URI, for `unparsed-text` and `json-doc`, with the encodings it declares. */
    resources: childrenNamed(element, 'resource').map((resource) => ({
      file: fileOf(resource),
      uri: attribute(resource, 'uri'),
      encoding: resource.attributes.get('encoding'),
    })),
    /** The collections it supplies by URI, `''` for the default: their documents' files, or the query giving their items. */
    collections: childrenNamed(element, 'collection').map((collection) => ({
      uri: attribute(collection, 'uri'),
      files: childrenNamed(collection, 'source').map((source) => fileOf(source)),
      query: childNamed(collection, 'query')?.text,
    })),
    namespaces,
    /** The static base URI it sets, or `#UNDEFINED` when it makes the base URI absent. */
    staticBaseURI: childNamed(element, 'static-base-uri')?.attributes.get('uri'),
    /** Whether one of the collations it declares is to be the default. */
    hasDefaultCollation: childrenNamed(element, 'collation').some((each) => attribute(each, 'default') === 'true'),
    decimalFormats: childrenNamed(element, 'decimal-format').map((each) => readDecimalFormat(each, namespaces)),
    /** What it declares beyond sources, parameters, namespaces and a base URI, by element name, such as `decimal-format`. */
    otherDeclarations: [...declared],
  };
}

/** One test case of the suite. */
export interface Qt3Test extends SuiteTest {
  readonly environment: Qt3Environment;
  readonly expression: string;
}

/** What tests need that the catalog does not say: a document type declaration read, or a collation's `alternate` parameter. */
const IMPLICIT_DEPENDENCIES: ImplicitDependencies = [
  { type: 'feature', value: 'infoset-dtd', tests: /^(?:fn-in-scope-prefixes-25|parse-xml-010)$/ },
  {
    type: 'feature',
    value: 'advanced-uca-fallback',
    tests: /^fo-test-fn-(?:contains|starts-with|ends-with|substring-before|substring-after)-00[4-8]$/,
  },
];

/** Reads every test case of the suite unpacked at `root`, or of the test sets that `includes` names, in catalog order. */
export function readQt3Tests(root: string, includes?: (testSet: string) => boolean): Qt3Test[] {
  return readCatalog(
    root,
    {
      readEnvironment,
      readDependencies: (element) =>
        childrenNamed(element, 'dependency').map((dependency) => ({
          type: attribute(dependency, 'type'),
          value: attribute(dependency, 'value'),
          satisfied: dependency.attributes.get('satisfied') !== 'false',
        })),
      implicitDependencies: IMPLICIT_DEPENDENCIES,
      readTest: (common, testCase, environment) => {
        const test = childNamed(testCase, 'test');
        return { ...common, environment, expression: test === undefined ? '' : readText(test, common.testSetURI) };
      },
    },
    includes
  );
}
