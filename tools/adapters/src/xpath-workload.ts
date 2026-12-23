import { pathToFileURL } from 'node:url';
import type { Input } from './adapter.ts';
import { decode } from './decode.ts';
import type { Tasks } from './tasks.ts';
import type { XPathAdapter, XPathContext } from './xpath-adapter.ts';
import { AXIS_QUERIES, queriesFor } from './xpath-queries.ts';

/** How many times the `compile` workload compiles each query in one pass. */
export const QUERY_COMPILES = 200;

/** The document the workloads that time compiling run what they compile over: one element, so running costs next to nothing. */
export const TINY_DOCUMENT = '<compile/>';

/** The variables and namespaces the queries use: none, as one object, so a processor can cache by it. */
const NONE: Readonly<Record<string, never>> = {};

/** A number that makes each compiled copy of a query unique, so that no library's cache of compiled expressions answers. */
let copies = 0;

/** The milliseconds each `axes` query took since `getAndResetQueryTimes` last ran, by query, summed over documents. */
let queryTimes: number[] = [];

/** The times the `axes` workload's queries took since the last call, by query, which are then forgotten. */
export function getAndResetQueryTimes(): number[] {
  const times = queryTimes;
  queryTimes = [];
  return times;
}

/** What one `axes` query counts for: its nodes, the number it gives, or 1 or 0 for the boolean it gives. */
function resultCount(
  processor: XPathAdapter,
  query: string,
  context: XPathContext,
  resultType: 'number' | 'boolean' | undefined
): number {
  if (resultType === 'number') return Number(processor.evaluateString(query, context));
  if (resultType === 'boolean') return processor.evaluateBoolean(query, context) ? 1 : 0;
  return itemCount(processor.evaluate(query, context));
}

/** Runs the `axes` queries one by one, timing each; gives the sum of what each counts for, which every library must agree on. */
function walkAxes(processor: XPathAdapter, context: XPathContext): number {
  let total = 0;
  for (const [index, [, query, resultType]] of AXIS_QUERIES.entries()) {
    const start = performance.now();
    total += resultCount(processor, query, context, resultType);
    queryTimes[index] = (queryTimes[index] ?? 0) + performance.now() - start;
  }
  return total;
}

/** The items an `evaluate` result holds: an array's or a sequence object's length, or one. */
function itemCount(result: unknown): number {
  if (Array.isArray(result)) return result.length;
  const isSequence = typeof result === 'object' && result !== null && Symbol.iterator in result && 'length' in result;
  return isSequence ? Number(result.length) : 1;
}

/** The context the queries run in: a document, with neither variables nor namespaces. */
function contextOf(contextItem: unknown): XPathContext {
  return { contextItem, variables: NONE, namespaces: NONE };
}

/** The `xpath`, `axes` and `compile` workloads, run through an XPath processor over documents parsed before timing. */
export function xpathTasks(processor: XPathAdapter): Tasks {
  const parse = (input: Input, text: string) => processor.parseDocument(text, pathToFileURL(input.path).href);
  const parseInput = (input: Input) => parse(input, decode(input.bytes));
  return {
    xpath: {
      prepare: parseInput,
      run(input, document) {
        const context = contextOf(document);
        let items = 0;
        for (const query of queriesFor(input.path)) items += itemCount(processor.evaluate(query, context));
        return items;
      },
    },
    axes: { prepare: parseInput, run: (_input, document) => walkAxes(processor, contextOf(document)) },
    compile: {
      prepare: (input) => parse(input, TINY_DOCUMENT),
      run(input, document) {
        const context = contextOf(document);
        const queries = queriesFor(input.path);
        for (let repeat = 0; repeat < QUERY_COMPILES; repeat++) {
          for (const query of queries) processor.evaluate(`${query} (: ${copies++} :)`, context);
        }
        return QUERY_COMPILES * queries.length;
      },
    },
  };
}
