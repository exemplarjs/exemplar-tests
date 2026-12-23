import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { exemplarAdapter } from '@exemplarjs/adapters';
import { suiteRoot } from '../../../src/suites.ts';
import { readXmltsTests } from '../../../src/xmlts/catalog.ts';
import { CONFIGURATIONS } from '../../../src/xmlts/collect.ts';
import { mutate, mutations } from '../../../src/xmlts/mutate.ts';
import { summaryOf } from '../../helpers/summary.ts';

const root = await suiteRoot('xmlts');
const documents = readXmltsTests(root).map((xmltsTest) => ({ ...xmltsTest, bytes: readFileSync(xmltsTest.path) }));
// The release run scales the number of runs up; a failure's seed and path replay it.
const RUNS = 300 * Number(process.env['EXEMPLAR_FUZZ_SCALE'] ?? 1);
const SEED = process.env['EXEMPLAR_FUZZ_SEED'];
const REPLAY_PATH = process.env['EXEMPLAR_FUZZ_PATH'];

test.prop(
  [fc.nat(documents.length - 1), mutations, fc.constantFrom(...CONFIGURATIONS), fc.integer({ min: 1, max: 64 })],
  {
    numRuns: RUNS,
    ...(SEED !== undefined && { seed: Number(SEED) }),
    ...(REPLAY_PATH !== undefined && { path: REPLAY_PATH }),
  }
)(
  'a mutated suite document parses, or fails with a located XMLError, the same in chunks',
  async (index, mutationList, configuration, chunkSize) => {
    const document = documents[index] as (typeof documents)[number];
    const source = { bytes: mutate(document.bytes, mutationList), systemId: pathToFileURL(document.path).href };
    const options = { namespaceAware: document.namespaceAware, root };
    const started = performance.now();
    const whole = await exemplarAdapter.parse(source, configuration, 'second', options);
    expect(performance.now() - started, 'parsing time in ms').toBeLessThan(5000);
    if (!whole.accepted) {
      // An outcome without a code is something other than an XMLError.
      expect(whole.code, whole.message).toBeDefined();
      expect(whole.line).toBeGreaterThanOrEqual(1);
      expect(whole.column).toBeGreaterThanOrEqual(1);
    }
    const fed = await exemplarAdapter.parse(source, configuration, 'second', {
      ...options,
      api: 'async-cursor',
      chunkSize,
    });
    expect(summaryOf(fed), `async cursor in chunks of ${chunkSize}`).toBe(summaryOf(whole));
  },
  10_000 + RUNS * 5
);
