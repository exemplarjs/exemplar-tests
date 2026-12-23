/** A decimal format a context declares: its name, if any, and its properties by `xsl:decimal-format` attribute name. */
export interface XPathDecimalFormat {
  readonly name?: string;
  readonly properties: Readonly<Record<string, string>>;
}

/** A text resource by URI: the file holding it, and the encoding it declares, as an HTTP charset would. */
export interface TextResource {
  readonly file: string;
  readonly encoding?: string | undefined;
}

/** A collection: its documents' files, or the expression whose items it holds. */
export interface CollectionResource {
  readonly files: readonly string[];
  readonly query?: string | undefined;
}

/** What a test reads by absolute URI, for an adapter that sets up a test's resources. */
export interface XPathResources {
  /** Documents, by URI, to the file holding each. */
  readonly documents: ReadonlyMap<string, string>;
  readonly texts: ReadonlyMap<string, TextResource>;
  /** Collections by URI, the default by `''`. */
  readonly collections: ReadonlyMap<string, CollectionResource>;
}

/** What an XPath expression is evaluated with, as a test or benchmark sets it up. */
export interface XPathContext {
  /** The context item: a document the adapter parsed, or absent. */
  readonly contextItem?: unknown;
  /** Documents bound to variables, by variable name without the `$`. */
  readonly variables: Readonly<Record<string, unknown>>;
  /** Statically known namespaces, by prefix. */
  readonly namespaces: Readonly<Record<string, string>>;
  readonly staticBaseURI?: string;
  readonly resources?: XPathResources;
  readonly decimalFormats?: readonly XPathDecimalFormat[];
  /** Whether expressions are compiled in XPath 1.0 compatibility mode, as a test that depends on it asks. */
  readonly xpath10Compatible?: boolean;
}

/**
 * One XPath 3.1 processor, as the QT3 runner and the `xpath` benchmark use it.
 * Results are opaque: the runner checks them with further expressions in the same processor.
 */
export interface XPathAdapter {
  readonly name: string;
  readonly version: string;
  /** The declarations of a test's environment it sets up beyond documents and variables, by element name, such as `resource`. */
  readonly capabilities: ReadonlySet<string>;
  /** Parses a document, which a context can then hold as its context item or a variable. */
  parseDocument(text: string, uri: string): Promise<unknown>;
  /** Reads a file as a document with the processor's own parser, bytes and all; `uri` is the URI a test gives it, for a processor that can take one. */
  readDocument(file: string, uri: string): Promise<unknown>;
  /** Evaluates an expression; throws the processor's error when evaluation fails. */
  evaluate(expression: string, context: XPathContext): unknown;
  /** Evaluates an expression asynchronously, when the processor can; the runner then judges that result, bound to `$result`. */
  evaluateAsync?(expression: string, context: XPathContext): Promise<unknown>;
  /** Evaluates an expression to its effective boolean value. */
  evaluateBoolean(expression: string, context: XPathContext): boolean;
  /** Evaluates an expression whose result is one string. */
  evaluateString(expression: string, context: XPathContext): string;
}
