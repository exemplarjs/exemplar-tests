import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Harness, javaVersion } from '@exemplarjs/test-common';
import type { XmlParser } from './adapter.ts';
import { type CanonicalWriter, canonicalBy } from './canonical.ts';

/** What the harness answers: the document's version, validity errors and events, each a method of the writer and its arguments, or why it was rejected. */
type HarnessAnswer =
  | {
      readonly version: string;
      readonly validityErrors: number;
      readonly events: readonly (readonly [keyof CanonicalWriter, ...unknown[]])[];
    }
  | { readonly message: string };

/** Creates an adapter for the JDK's Xerces, which gives verdicts and canonical output. */
export function createXercesAdapter(): XmlParser {
  let harness: Harness | undefined;
  return {
    name: 'xerces',
    version: `JDK ${javaVersion()}`,
    parse: canonicalBy(async (writer, { systemId }, { namespaceAware = true, root }, configuration) => {
      harness ??= new Harness('xml.XercesHarness');
      const file = fileURLToPath(systemId);
      const answer = await harness.ask<HarnessAnswer>(
        configuration,
        `${namespaceAware}`,
        root ?? path.dirname(file),
        file
      );
      if ('message' in answer) throw new Error(answer.message);
      writer.version(answer.version);
      for (const [method, ...values] of answer.events) Reflect.apply(writer[method], writer, values);
      return answer.validityErrors;
    }),
  };
}
