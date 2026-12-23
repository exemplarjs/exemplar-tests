/** The part of Saxon-JS 2.7's API the adapters use; Saxon-JS ships no type declarations. */
declare module 'saxon-js' {
  /** Options for `XPath.evaluate`, as the adapters use them. */
  interface XPathOptions {
    readonly params?: Readonly<Record<string, unknown>>;
    readonly namespaceContext?: Readonly<Record<string, string>>;
    /** The namespace of element names without a prefix. */
    readonly xpathDefaultNamespace?: string;
    readonly staticBaseURI?: string;
    /** The unnamed decimal format's properties; without it there is none. */
    readonly defaultDecimalFormat?: Readonly<Record<string, string>>;
    /** Other decimal formats' properties, by name, as `Q{uri}local` or a local name. */
    readonly namedDecimalFormats?: Readonly<Record<string, Readonly<Record<string, string>>>>;
    /** `xdm` returns the result as Saxon's own items, which can be passed back as parameters. */
    readonly resultForm?: 'default' | 'array' | 'xdm';
  }
  const SaxonJS: {
    /** Reads a file as text, decoding it as Saxon-JS does. */
    getResource(options: { readonly file: string; readonly type: 'text' }): Promise<string>;
    /** Parses a document; with `type: 'xml'` the promise gives a W3C DOM document. */
    getResource(
      options:
        | { readonly text: string; readonly type: 'xml'; readonly baseURI?: string }
        | { readonly file: string; readonly type: 'xml' }
    ): Promise<unknown>;
    readonly XPath: { evaluate(expression: string, contextItem: unknown, options?: XPathOptions): unknown };
    /** Runs a compiled stylesheet: from its SEF file, or from the internal form an earlier transform gave back. */
    transform(options: TransformOptions): TransformResult;
  };
  /** Options for `transform`, as the adapters use them. */
  interface TransformOptions {
    readonly stylesheetFileName?: string;
    readonly stylesheetInternal?: unknown;
    readonly sourceText?: string;
    readonly sourceNode?: unknown;
    readonly destination: 'serialized';
    /** Serialization parameters, such as `method`, in place of those of the stylesheet's `xsl:output`. */
    readonly outputProperties?: Readonly<Record<string, unknown>>;
  }
  /** What `transform` gives: the principal result serialized, and the stylesheet's internal form for reuse. */
  interface TransformResult {
    readonly principalResult: string;
    readonly stylesheetInternal: unknown;
  }
  export default SaxonJS;
}
