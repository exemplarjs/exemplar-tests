/** Runs QT3 tests with an XPath processor that has an adapter. */
import { pathToFileURL } from 'node:url';
import type { XPathAdapter, XPathContext } from '@exemplarjs/adapters';
import type { Runner } from '../suite.ts';
import { type Outcome, toRaisedError } from '../test-sets/assertions.ts';
import { notRunReason } from './applicability.ts';
import type { XPathResult } from './assertions.ts';
import type { Qt3Test } from './catalog.ts';
import {
  needsCompatibilityMode,
  resourcesOf,
  resultFrom,
  staticBaseOf,
  withBindings,
  withResolvedNames,
} from './context.ts';

/** Makes what runs tests with an adapter's processor, each document parsed once and shared by the tests. */
export function adapterRunner(adapter: XPathAdapter): Runner<Qt3Test, Outcome<XPathResult>> {
  const documents = new Map<string, Promise<unknown>>();

  /** A file's document, which the processor reads itself, so that its own reading of bytes and encodings is what is tested. */
  const documentOf = (file: string, uri = pathToFileURL(file).href): Promise<unknown> =>
    documents.getOrInsertComputed(file, () => adapter.readDocument(file, uri));

  /** The adapter context for a test's environment, with what it reads by URI, for an adapter that can. */
  const contextFor = async (test: Qt3Test): Promise<XPathContext> => {
    const { sources, namespaces, decimalFormats } = test.environment;
    const variables: Record<string, unknown> = {};
    let contextItem: unknown;
    // A source without a role is read by URI alone, and may be one a test expects not to parse.
    for (const { role, file, uri } of sources) {
      if (role === undefined) continue;
      // eslint-disable-next-line no-await-in-loop -- each document is parsed once, so they are read in turn
      const document = await documentOf(file, uri);
      if (role === '.') contextItem = document;
      else variables[role.slice(1)] = document;
    }
    const staticBaseURI = staticBaseOf(test);
    return {
      variables,
      namespaces,
      ...(contextItem !== undefined && { contextItem }),
      ...(staticBaseURI !== undefined && { staticBaseURI }),
      resources: resourcesOf(test),
      ...(decimalFormats.length > 0 && { decimalFormats }),
      xpath10Compatible: needsCompatibilityMode(test),
    };
  };

  return {
    notRunReason: (test) => notRunReason(test, adapter.capabilities),
    async run(test): Promise<Outcome<XPathResult>> {
      const context = await contextFor(test);
      const expression = withBindings(test, test.expression);
      let value: unknown;
      try {
        value = await (adapter.evaluateAsync?.(expression, context) ?? adapter.evaluate(expression, context));
      } catch (error) {
        return { kind: 'error', ...toRaisedError(error) };
      }
      // A result evaluated asynchronously is queried as it is, rather than evaluated again in each query.
      const isAsync = adapter.evaluateAsync !== undefined;
      const queryContext = isAsync ? { ...context, variables: { ...context.variables, result: value } } : context;
      const bindings = isAsync ? [] : [`$result := (${test.expression})`];
      const boundQuery = (query: string) => withBindings(test, withResolvedNames(test, query), ...bindings);
      return { kind: 'value', ...resultFrom((query) => adapter.evaluateString(boundQuery(query), queryContext)) };
    },
  };
}
