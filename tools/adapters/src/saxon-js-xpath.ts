import type SaxonJS from 'saxon-js';
import { installedVersion } from './decode.ts';
import { loadSaxonJs } from './saxon-js-loader.ts';
import type { XPathAdapter, XPathContext, XPathDecimalFormat } from './xpath-adapter.ts';

/** The options a context's decimal formats give, which Saxon-JS takes by the same attribute names. */
function decimalFormatOptions(decimalFormats: readonly XPathDecimalFormat[]) {
  const formats = decimalFormats.map(({ name = '', properties }) => [name, properties] as const);
  const { '': unnamed, ...named } = Object.fromEntries(formats);
  return { ...(unnamed && { defaultDecimalFormat: unnamed }), namedDecimalFormats: named };
}

/** Evaluates an expression in a context, with any options besides those the context gives. */
function evaluate(
  expression: string,
  context: XPathContext,
  options?: Parameters<typeof SaxonJS.XPath.evaluate>[2]
): unknown {
  return loadSaxonJs().XPath.evaluate(expression, context.contextItem ?? null, {
    params: context.variables,
    namespaceContext: context.namespaces,
    ...(context.namespaces[''] !== undefined && { xpathDefaultNamespace: context.namespaces[''] }),
    ...(context.staticBaseURI !== undefined && { staticBaseURI: context.staticBaseURI }),
    ...options,
    ...(context.decimalFormats && decimalFormatOptions(context.decimalFormats)),
  });
}

/** Gives a result as Saxon-JS's own items, which can be passed back as parameters. */
const AS_ITEMS = { resultForm: 'xdm' } as const;

/** Saxon-JS 2 through `SaxonJS.XPath.evaluate`, with its own XML parser. */
export const saxonJs2XPathAdapter: XPathAdapter = {
  name: 'saxon-js-2',
  version: installedVersion('saxon-js'),
  capabilities: new Set(['decimal-format']),
  parseDocument: (text, uri) => loadSaxonJs().getResource({ text, type: 'xml', baseURI: uri }),
  // Saxon-JS takes a base URI only with text, so it reads the file as text first, decoding it itself.
  readDocument: async (file, uri) =>
    saxonJs2XPathAdapter.parseDocument(await loadSaxonJs().getResource({ file, type: 'text' }), uri),
  evaluate: (expression, context) => evaluate(expression, context, AS_ITEMS),
  // The conformance runs judge this result as given, since format-number fails when nested in a check.
  evaluateAsync: (expression, context) =>
    // Saxon-JS has a default decimal format only when given one; the empty one is the standard's.
    Promise.resolve(evaluate(expression, context, { ...AS_ITEMS, defaultDecimalFormat: {} })),
  evaluateBoolean: (expression, context) => evaluate(`boolean((${expression}))`, context) === true,
  evaluateString: (expression, context) => String(evaluate(`string((${expression}))`, context)),
};
