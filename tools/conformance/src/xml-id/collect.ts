/** The xml:id suite, run by exemplar and by the JDK's parser. */
import { Harness, LIMITS, sourceOf } from '@exemplarjs/test-common';
import { EventType, XMLInputFactory } from '@exemplarjs/xml';
import { unmetNotes } from '../claims.ts';
import { JDK } from '../processor.ts';
import type { Suite } from '../suite.ts';
import { type XmlIdTest, readXmlIdTests } from './catalog.ts';

/** What reading a test document found: its IDs in document order and whether an xml:id error was reported, or why it could not be read. */
type Result = { readonly ids: readonly string[]; readonly hasXmlIdError?: boolean } | { readonly message: string };

/** Reads a test document with exemplar's cursor, collecting the values of attributes of type ID. */
function readIds(test: XmlIdTest): Result {
  const ids: string[] = [];
  let hasXmlIdError = false;
  const recordXmlIdError = ({ code }: { readonly code: string }): void => {
    hasXmlIdError ||= code.startsWith('XMLID_');
  };
  // exemplar reports what an xml:id breaks as a warning; the suite asks only that it is reported.
  const factory = new XMLInputFactory({
    errorHandler: { error: recordXmlIdError, warning: recordXmlIdError },
    limits: LIMITS,
  });
  const reader = factory.createStreamReader(sourceOf(test.path));
  for (let event = reader.next(); event !== EventType.END_DOCUMENT; event = reader.next()) {
    if (event !== EventType.START_ELEMENT) continue;
    for (let i = 0; i < reader.attributeCount(); i++) {
      if (reader.attributeType(i) === 'ID') ids.push(reader.attributeValue(i));
    }
  }
  return { ids, hasXmlIdError };
}

/** How the suite is read, run and judged: a test's IDs must be the expected ones, and an error test must report an xml:id error. */
export const suite: Suite<XmlIdTest, Result> = {
  id: 'xml-id',
  readTests: readXmlIdTests,
  entry: ({ id, category }) => ({ category: 'xml:id', group: category, name: id }),
  runnerFactories: {
    exemplar: () => ({ run: readIds }),
    [JDK]() {
      const harness = new Harness('xml.JdkHarness');
      return {
        run({ features, path }) {
          // A test that takes its IDs from a schema is validated against it.
          const schema = features.includes('schema') ? ',schemaValidating' : '';
          return harness.ask('ids', `namespaceAware,expandEntityReferences${schema}`, path);
        },
      };
    },
  },
  judge(test, result) {
    if ('message' in result) return { reason: result.message, output: { verdict: 'rejected' } };
    const { ids, hasXmlIdError = false } = result;
    let reason: string | undefined;
    if (ids.join('\n') !== test.ids.join('\n')) reason = `expected the IDs [${test.ids.join(', ')}]`;
    else if (test.category === 'error' && !hasXmlIdError) reason = 'reported no xml:id error';
    return { reason, output: { verdict: `IDs [${ids.join(', ')}]${hasXmlIdError ? ', xml:id error reported' : ''}` } };
  },
  unmetNotes: ({ features }, claims) => unmetNotes(claims, features),
};
