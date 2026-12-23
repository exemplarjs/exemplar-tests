import { describe, expect, inject, it } from 'vitest';
import { outcomeOf } from '@exemplarjs/adapters/exemplar-outcome';
import { canonicalize } from '@exemplarjs/canonical';
import type { InputOptions } from '@exemplarjs/xml';
import { applies, failureReason, outputMatches } from '../../../src/xmlts/verdict.ts';

const { root, tests, files, expectedFailures } = inject('xmlts');
const base = `file://${root}/`;
/** The suite's folder, as Vite serves it. */
const served = root.slice(root.lastIndexOf('/'));

/** Every suite file, fetched before the tests run, by `file:` URL. */
async function fetchAll(): Promise<Map<string, Uint8Array>> {
  const contents = new Map<string, Uint8Array>();
  const queue = [...files];
  const worker = async (): Promise<void> => {
    for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
      // eslint-disable-next-line no-await-in-loop -- each worker fetches in turn; the workers run together
      const bytes = await fetch(`${served}/${file}`).then((response) => response.arrayBuffer());
      contents.set(new URL(file, base).href, new Uint8Array(bytes));
    }
  };
  await Promise.all(Array.from({ length: 16 }, worker));
  return contents;
}

const contents = await fetchAll();

/** How a factory reads the files a document names: from memory. */
const externalAccess: InputOptions = {
  accessExternalDTD: ['file'],
  accessExternalEntities: ['file'],
  entityResolver: {
    resolveEntity: ({ systemId, baseURI }) => {
      const uri = new URL(systemId ?? '', baseURI).href;
      const bytes = uri.startsWith(base) ? contents.get(uri) : undefined;
      return bytes === undefined ? undefined : { systemId: uri, bytes };
    },
  },
};

const decoder = new TextDecoder();

describe(`exemplar on the XML suite in ${navigator.userAgent}`, () => {
  for (const configuration of ['standalone', 'external', 'validating'] as const) {
    it(`passes every applicable test under ${configuration} but the expected failures`, async () => {
      const failed: string[] = [];
      const listed: string[] = [];
      let applicableCount = 0;
      for (const test of tests) {
        if (!applies(test)) continue;
        applicableCount++;
        const key = `xmlts/${test.id}/${configuration}`;
        if (key in expectedFailures) listed.push(key);
        const systemId = `file://${test.path}`;
        const source = { bytes: contents.get(systemId) as Uint8Array, systemId };
        // eslint-disable-next-line no-await-in-loop -- one document at a time
        const outcome = await outcomeOf(configuration, test.namespaceAware, externalAccess, (factory) =>
          canonicalize(factory.createStreamReader(source), { method: 'suite-second' })
        );
        const output = test.expectedOutput === undefined ? undefined : contents.get(`file://${test.expectedOutput}`);
        const expected = output === undefined ? undefined : decoder.decode(output);
        const matched = outputMatches(test, configuration, outcome, expected);
        if (failureReason(test, configuration, outcome, { matched, requireLocation: true }) !== undefined)
          failed.push(key);
      }
      expect(applicableCount, 'the tests testing.md counts').toBe(2272);
      expect(failed.toSorted()).toEqual(listed.toSorted());
    }, 120_000);
  }
});
