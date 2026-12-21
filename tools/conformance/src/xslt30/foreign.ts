/** What another processor gave for a test, read into exemplar's data model so that the same judges read it. */
import { LIMITS } from '@exemplarjs/test-common';
import { XdmDocumentBuilder, type XdmItem, type XdmNode, XdmValue, XS_NAMESPACE } from '@exemplarjs/xdm';
import { XMLError, XMLInputFactory } from '@exemplarjs/xml';
import { XPathCompiler } from '@exemplarjs/xpath';
import { attempt } from '../records.ts';
import type { RaisedError } from '../test-sets/assertions.ts';
import { once, type ResultDocument, type XsltResult } from './result.ts';

/** One item of a result as a driver writes it: a node as XML, an atomic value as text with its type, or another item, of which no more is said. */
interface ForeignItem {
  readonly kind: 'document' | 'node' | 'atomic' | 'other';
  readonly type?: string;
  readonly value: string;
}

/** A tree written as XML, and its serialization. */
interface ForeignDocument {
  readonly xml: string;
  readonly serialized: string;
}

/** What a driver writes of a test's run. */
export interface ForeignResult extends ForeignDocument {
  readonly serializationError?: RaisedError | undefined;
  /** The secondary results, by URI. */
  readonly secondary: Readonly<Record<string, ForeignDocument>>;
  /** Each message, written as XML. */
  readonly messages: readonly string[];
  /** The result as a sequence, for a test that asserts about it as one. */
  readonly items?: readonly ForeignItem[] | undefined;
}

/** Reads documents nested as deep as the tests make them, and one level more: the element a fragment is read in. */
const builder = new XdmDocumentBuilder(new XMLInputFactory({ limits: { elementDepth: LIMITS.elementDepth + 1 } }));

/** The errors of reading as XML 1.0 what XML 1.1 allows: control characters, and a prefix undeclared. */
const ONLY_IN_XML_11: ReadonlySet<string> = new Set([
  'WF_CHARACTER_REFERENCE',
  'WF_INVALID_CHARACTER',
  'NS_UNDECLARED_PREFIX',
]);

/** A tree written as XML, read again under its base URI: a document that may hold text or several elements at its top. */
function treeOf(text: string, baseURI?: string): XdmNode {
  try {
    return builder.parseFragment(text, baseURI);
  } catch (error) {
    if (!(error instanceof XMLError) || !ONLY_IN_XML_11.has(error.code)) throw error;
    return builder.parse({ text: `<?xml version="1.1"?>${text}`, ...(baseURI !== undefined && { systemId: baseURI }) });
  }
}

/** Constructs atomic values by their types' names; its cache holds each type's constructor once. */
const atomicValueCompiler = new XPathCompiler({ namespaces: { xs: XS_NAMESPACE } });

/** One item of a result as an exemplar item; one that cannot be carried over is an error. */
function itemOf({ kind, type = 'xs:string', value }: ForeignItem): XdmItem {
  if (kind === 'other') throw new TypeError('The item cannot be carried over');
  if (kind === 'document') return treeOf(value);
  const items =
    kind === 'node'
      ? treeOf(value).children()
      : atomicValueCompiler
          .compile(`${type}($value)`, { variables: ['value'] })
          .evaluate(undefined, { variables: { value } });
  return items.at(0) as XdmItem;
}

/** One result as the judges read it, a secondary one under its URI. */
function resultDocumentOf({ xml, serialized }: ForeignDocument, uri?: string): ResultDocument {
  return { document: once(() => treeOf(xml, uri)), serialized: () => serialized };
}

/** What a driver wrote of a test's run, as the judges read it. */
export function resultOf(foreignResult: ForeignResult): XsltResult {
  const value = attempt(() => foreignResult.items && XdmValue.from(foreignResult.items.map((item) => itemOf(item))));
  return {
    ...resultDocumentOf(foreignResult),
    ...(value !== undefined && { value: () => value }),
    secondary: new Map(
      Object.entries(foreignResult.secondary).map(([uri, document]) => [
        URL.parse(uri)?.href ?? uri,
        resultDocumentOf(document, uri),
      ])
    ),
    messages: foreignResult.messages.map((message) => XdmValue.of(treeOf(message))),
    serializationError: foreignResult.serializationError,
  };
}
