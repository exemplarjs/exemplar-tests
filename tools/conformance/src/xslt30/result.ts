/** What running an XSLT test gives, whatever the processor, and how the judges and the report write it. */
import path from 'node:path';
import type { XdmNode, XdmValue } from '@exemplarjs/xdm';
import { XPathCompiler } from '@exemplarjs/xpath';
import { type Output, attempt, capped } from '../records.ts';
import type { Outcome, SuiteResult } from '../test-sets/assertions.ts';

/** One result of a run: its tree and its serialization, either of which may be an error. */
export interface ResultDocument {
  document(): XdmNode;
  serialized(): string;
}

/** What running a test gave: its principal result, its secondary results by URI and its messages. */
export interface XsltResult extends ResultDocument, SuiteResult {
  /** The result as a value, for a test that asserts about it as one: a function's result, or a template's. */
  readonly value?: () => XdmValue;
  readonly secondary: ReadonlyMap<string, ResultDocument>;
  /** The content of each message, as the stylesheet constructed it. */
  readonly messages: readonly XdmValue[];
}

/** What a supplier returns, cached after its first call. */
export function once<Value>(supplier: () => Value): () => Value {
  let cached: { readonly value: Value } | undefined;
  return () => {
    cached ??= { value: supplier() };
    return cached.value;
  };
}

/** Whether an error code is one of serialization's, raised after the transformation is done. */
export function isSerializationError(code: string): boolean {
  return /^SE[A-Z]{2}\d{4}$/.test(code);
}

/** The serializations results are compared in: XML 1.0, and XML 1.1 with prefixes undeclared where a tree has them out of scope. */
const XML_10 = new XPathCompiler().compile('serialize(., map { "omit-xml-declaration": true() })');
const XML_11 = new XPathCompiler().compile(
  'serialize(., map { "omit-xml-declaration": true(), "version": "1.1", "undeclare-prefixes": true() })'
);

/** A result tree as XML, in the XML version given, 1.0 by default. */
export function asXml(document: XdmNode, version: '1.0' | '1.1' = '1.0'): string {
  return (version === '1.1' ? XML_11 : XML_10).evaluateString(document);
}

/** Text without what a serializer may write either way: an XML declaration, line ends, a line after the DOCTYPE, and space at the ends. */
export function normalized(text: string): string {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/^<\?xml[^>]*\?>\s*/, '')
    .replace(/^(<!DOCTYPE[^>]*>)\s*/, '$1')
    .replaceAll('\r\n', '\n')
    .trim();
}

/** What a processor gave for a test, in the form processors are compared by. */
export function outputOf(outcome: Outcome<XsltResult>): Output {
  if (outcome.kind === 'error') return { verdict: `error ${outcome.code}`, message: outcome.message };
  // The principal result, then the secondary ones by URI, each under its file's name.
  const secondary = [...outcome.secondary].toSorted(([a], [b]) => (a < b ? -1 : 1));
  /** Every result converted by `toText`, joined; undefined when any of them cannot be converted. */
  const joined = (toText: (each: ResultDocument) => string) =>
    attempt(() =>
      capped(
        [toText(outcome), ...secondary.map(([uri, each]) => `\n[${path.basename(uri)}]\n${toText(each)}`)].join('')
      )
    );
  const error = outcome.serializationError;
  return {
    verdict: error === undefined ? 'result' : `result, then error ${error.code} serializing it`,
    text: joined((each) => normalized(each.serialized())),
    tree: joined((each) => asXml(each.document())),
    message: error?.message,
  };
}
