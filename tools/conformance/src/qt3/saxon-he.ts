/** Runs QT3 tests with Saxon-HE, all in one Java process (`xpath.SaxonHeQt3`). */
import { driverRunner } from '../saxon-he.ts';
import type { Runner } from '../suite.ts';
import type { Outcome } from '../test-sets/assertions.ts';
import { notRunReason } from './applicability.ts';
import { type XPathResult, checksIn } from './assertions.ts';
import type { Qt3Test } from './catalog.ts';
import {
  needsCompatibilityMode,
  RESULT_QUERIES,
  booleanQuery,
  resourcesOf,
  resultFrom,
  staticBaseOf,
  withBindings,
} from './context.ts';

/** The declarations of an environment the driver sets up. */
const DRIVER_CAPABILITIES: ReadonlySet<string> = new Set(['resource', 'decimal-format']);

/** The results of the queries a job runs over its test's result, each a string, or null when it raised an error. */
interface QueryResults {
  readonly queryResults: readonly (string | null)[];
}

/** The queries the driver runs over a test's result: how it is written, and each of its assertion's checks. */
function resultQueriesOf(test: Qt3Test): string[] {
  return [...Object.values(RESULT_QUERIES), ...checksIn(test.result, test).map((check) => booleanQuery(check))];
}

/** Runs the tests with Saxon-HE. */
export function saxonHeRunner(tests: readonly Qt3Test[]): Runner<Qt3Test, Outcome<XPathResult>> {
  return driverRunner<Qt3Test, QueryResults, XPathResult>(
    {
      mainClass: 'xpath.SaxonHeQt3',
      notRunReason: (test) =>
        notRunReason(test, DRIVER_CAPABILITIES) ??
        (test.environment.collections.some((collection) => collection.query !== undefined)
          ? 'a collection given by an expression'
          : undefined),
      jobOf: (test) => {
        const { documents, texts, collections } = resourcesOf(test);
        return {
          expression: withBindings(test, test.expression),
          namespaces: test.environment.namespaces,
          staticBaseURI: staticBaseOf(test),
          decimalFormats: test.environment.decimalFormats,
          sources: test.environment.sources.filter((source) => source.role !== undefined),
          documents: Object.fromEntries(documents),
          texts: Object.fromEntries(texts),
          collections: Object.fromEntries([...collections].map(([uri, { files }]) => [uri, files])),
          queries: resultQueriesOf(test).map((query) => withBindings(test, query)),
          backwardsCompatible: needsCompatibilityMode(test),
        };
      },
      resultOf: (test, { queryResults }) => {
        const queries = resultQueriesOf(test);
        return resultFrom((query) => {
          const queryResult = queryResults[queries.indexOf(query)];
          if (queryResult === null || queryResult === undefined)
            throw new Error('Saxon-HE raised an error evaluating this');
          return queryResult;
        });
      },
    },
    tests
  );
}
