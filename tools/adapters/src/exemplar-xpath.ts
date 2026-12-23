import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LIMITS } from '@exemplarjs/test-common';
import { XdmDocumentBuilder, type XdmItem } from '@exemplarjs/xdm';
import { type ResolvedSource, XMLInputFactory } from '@exemplarjs/xml';
import { fileResolver } from '@exemplarjs/xml/resolvers/file';
import {
  type CollectionResolution,
  type DecimalFormatProperties,
  type EvaluationOptions,
  type FunctionGroup,
  XPathCompiler,
  type XPathCompilerOptions,
  type XPathExecutable,
} from '@exemplarjs/xpath';
import { directoryCollections } from '@exemplarjs/xpath/resolvers/directory';
import { transformFunctions } from '@exemplarjs/xslt';
import { installedVersion } from './decode.ts';
import { type ExecutionMode, fileAccessOptions } from './exemplar-build.ts';
import type { XPathAdapter, XPathContext, XPathResources } from './xpath-adapter.ts';

/** A decimal format's properties as exemplar names them, from their attribute names: `per-mille` as `perMille`, `NaN` as `notANumber`. */
function formatProperties(properties: Readonly<Record<string, string>>): DecimalFormatProperties {
  return Object.fromEntries(
    Object.entries(properties).map(([attribute, value]) => [
      attribute.replace('NaN', 'notANumber').replaceAll(/-(\w)/gv, (_, letter: string) => letter.toUpperCase()),
      value,
    ])
  );
}

/** The compiler options a context's decimal formats give: the unnamed one, and the others by name, as `Q{uri}local` where it can be. */
function decimalFormatOptions(context: XPathContext): Pick<XPathCompilerOptions, 'decimalFormat' | 'decimalFormats'> {
  const formats =
    context.decimalFormats?.map(({ name = '', properties }) => [name, formatProperties(properties)]) ?? [];
  const { '': decimalFormat, ...decimalFormats } = Object.fromEntries(formats);
  return { ...(decimalFormat !== undefined && { decimalFormat }), decimalFormats };
}

/** A file's bytes as a resolver supplies them, under the URI asked for; undefined for one that cannot be read, such as a directory. */
function fileSource(uri: string, file: string, encoding?: string): ResolvedSource | undefined {
  try {
    return { bytes: readFileSync(file), systemId: uri, ...(encoding !== undefined && { encoding }) };
  } catch {
    return undefined;
  }
}

/** What a URI names among a test's documents and text resources, or as any other `file:` URI, as the suite's files. */
function resolved(resources: XPathResources, reference: string, base?: string): ResolvedSource | undefined {
  const href = URL.parse(reference, base)?.href;
  if (href === undefined) return undefined;
  const text = resources.texts.get(href);
  if (text !== undefined) return fileSource(href, text.file, text.encoding);
  const document = resources.documents.get(href) ?? (href.startsWith('file:') ? fileURLToPath(href) : undefined);
  return document === undefined ? undefined : fileSource(href, document);
}

/** Lists the files of a directory a `file:` collection URI names, for the suite's `directory-as-collection-uri` test. */
const directoryResolver = directoryCollections({ root: '/' });

/** What a URI names among a test's collections, each its documents' file URLs or its query's items; else a directory's files. */
function collected(resources: XPathResources, uri: string | undefined): CollectionResolution {
  const collection = resources.collections.get(uri ?? '');
  if (collection === undefined) return uri === undefined ? undefined : directoryResolver.resolveCollection(uri);
  if (collection.query !== undefined) return new XPathCompiler().compile(collection.query).evaluate().toArray();
  return collection.files.map((file) => pathToFileURL(file).href);
}

/** Reads the external entities and DTDs of the documents an expression reads from the suite's files, as `parse-xml` tests ask. */
const resourceFactory = new XMLInputFactory({ ...fileAccessOptions(fileResolver({ root: '/' })), limits: LIMITS });

/** Builds the documents an expression reads. */
const resourceBuilder = new XdmDocumentBuilder(resourceFactory);

/** How resolvers answer: synchronously, or, for the async adapter, with a promise. */
export type Answer = <Value>(value: Value) => Value | Promise<Awaited<Value>>;
export const ANSWERS: Readonly<Record<ExecutionMode, Answer>> = {
  sync: (value) => value,
  async: (value) => Promise.resolve(value),
};

/** What an evaluation is given in a context: the context item, the variables and what it reads by URI, its traces unheard. */
function argumentsFor(context: XPathContext, answer = ANSWERS.sync) {
  const { contextItem, variables, resources } = context;
  const options: EvaluationOptions | undefined = resources && {
    resources: {
      uriResolver: { resolve: (reference, base) => answer(resolved(resources, reference, base)) },
      collectionResolver: { resolveCollection: (uri) => answer(collected(resources, uri)) },
      builder: resourceBuilder,
    },
  };
  return [(contextItem as XdmItem | undefined) ?? null, { variables, listener: {}, ...options }] as const;
}

/**
 * exemplar's own XPath 3.1 processor, from one build's compiler and a builder of its XDM trees, with any function groups
 * besides the compiler's own; with `async`, evaluating with `evaluateAsync`.
 */
export function createExemplarXPathAdapter(
  Compiler: typeof XPathCompiler,
  builder: XdmDocumentBuilder,
  functions: readonly FunctionGroup[] = [],
  mode: ExecutionMode = 'sync'
): XPathAdapter {
  // Compilers by namespaces and base URI, so that contexts sharing an environment share one.
  const compilers = new Map<string, XPathCompiler>();
  const compilerFor = (context: XPathContext): XPathCompiler => {
    const { namespaces: contextNamespaces, staticBaseURI, decimalFormats, xpath10Compatible = false } = context;
    const key = JSON.stringify([contextNamespaces, staticBaseURI, decimalFormats, xpath10Compatible]);
    let compiler = compilers.get(key);
    if (compiler === undefined) {
      // QT3 gives the default element namespace as the namespace of the prefix ''.
      const { '': defaultElementNamespace = '', ...namespaces } = contextNamespaces;
      // No cache, so that each call compiles, as the other processors' adapters do.
      compiler = new Compiler({
        cache: false,
        namespaces,
        functions,
        defaultElementNamespace,
        ...(staticBaseURI !== undefined && { baseURI: staticBaseURI }),
        ...decimalFormatOptions(context),
        xpath10Compatible,
      });
      compilers.set(key, compiler);
    }
    return compiler;
  };
  const compiled = (expression: string, context: XPathContext): XPathExecutable<Record<string, unknown>> =>
    compilerFor(context).compile(expression, { variables: Object.keys(context.variables) });
  return {
    name: mode === 'async' ? 'exemplar-async' : 'exemplar',
    version: installedVersion('@exemplarjs/xpath'),
    capabilities: new Set(['resource', 'decimal-format']),
    parseDocument: (text, uri) => Promise.resolve(builder.parse({ text, systemId: uri })),
    readDocument: (file, uri) => Promise.resolve(builder.parse({ bytes: readFileSync(file), systemId: uri })),
    evaluate: (expression, context) => compiled(expression, context).evaluate(...argumentsFor(context)),
    ...(mode === 'async' && {
      evaluateAsync: (expression, context) =>
        compiled(expression, context).evaluateAsync(...argumentsFor(context, ANSWERS.async)),
    }),
    evaluateBoolean: (expression, context) => compiled(expression, context).evaluateBoolean(...argumentsFor(context)),
    evaluateString: (expression, context) => compiled(expression, context).evaluateString(...argumentsFor(context)),
  };
}

/** What the conformance runs' processors are made from: this workspace's build, with `fn:transform`. */
const LINKED_ARGUMENTS = [
  XPathCompiler,
  new XdmDocumentBuilder(new XMLInputFactory({ limits: LIMITS })),
  [transformFunctions],
] as const;

/** exemplar's XPath processor as this workspace links it. */
export const exemplarXPathAdapter: XPathAdapter = createExemplarXPathAdapter(...LINKED_ARGUMENTS);

/** The same, evaluating with `evaluateAsync` and resolvers that answer with promises. */
export const exemplarAsyncXPathAdapter: XPathAdapter = createExemplarXPathAdapter(...LINKED_ARGUMENTS, 'async');
