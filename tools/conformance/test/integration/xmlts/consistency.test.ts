import { describe, expect, it } from 'vitest';
import {
  type Configuration,
  type ExemplarApi,
  type Outcome,
  type ParseOptions,
  decode,
  exemplarAdapter,
} from '@exemplarjs/adapters';
import { sourceOf } from '@exemplarjs/test-common';
import { suiteRoot } from '../../../src/suites.ts';
import { type XmltsTest, readXmltsTests } from '../../../src/xmlts/catalog.ts';
import { summaryOf } from '../../helpers/summary.ts';

const root = await suiteRoot('xmlts');
const tests = readXmltsTests(root).map((test) => [test.id, test] as const);
const CHUNK_SIZES = [1, 2, 3, 7, 64, 4096];
const DOM_APIS: readonly ExemplarApi[] = ['dom', 'async-dom'];
const APIS: readonly ExemplarApi[] = ['events', 'sax', 'async-cursor', 'async-events', 'async-sax', 'round-trip'];

/** Reads a document with the options given. */
type Read = (options?: ParseOptions) => Promise<Outcome>;

/** What reads a test's document under a configuration. */
function readerOf(test: XmltsTest, configuration: Configuration): Read {
  const source = sourceOf(test.path);
  return async (options = {}) =>
    exemplarAdapter.parse(source, configuration, 'second', { namespaceAware: test.namespaceAware, root, ...options });
}

/** Whether the bytes decode to a string the way a caller would decode them. */
function isDecodable(bytes: Uint8Array): boolean {
  try {
    decode(bytes);
    return true;
  } catch {
    return false;
  }
}

/** Checks that every API reads a document as the cursor did; gives what the DOM read. */
async function expectEveryApiToAgree(read: Read, cursorSummary: string): Promise<string> {
  // eslint-disable-next-line no-await-in-loop -- reads run in turn, so a failure names the first option that differs
  for (const api of APIS) expect(summaryOf(await read({ api })), `with ${api}`).toBe(cursorSummary);
  // The DOM has no place for processing instructions in the DTD, so it is compared with SAX told to leave them out.
  const domSummary = summaryOf(await read({ api: 'sax', dtdProcessingInstructions: false }));
  // eslint-disable-next-line no-await-in-loop -- reads run in turn, so a failure names the first option that differs
  for (const api of DOM_APIS) expect(summaryOf(await read({ api })), `with ${api}`).toBe(domSummary);
  return domSummary;
}

describe('exemplar reads every suite document the same way however it arrives and whichever API reads it', () => {
  it.each(tests)('%s', async (_id, test) => {
    const read = readerOf(test, 'standalone');
    const whole = await read();
    const cursorSummary = summaryOf(whole);
    for (const chunkSize of CHUNK_SIZES) {
      // eslint-disable-next-line no-await-in-loop -- reads run in turn, so a failure names the first option that differs
      expect(summaryOf(await read({ chunkSize })), `in chunks of ${chunkSize} bytes`).toBe(cursorSummary);
      // eslint-disable-next-line no-await-in-loop -- reads run in turn, so a failure names the first option that differs
      const asyncOutcome = await read({ api: 'async-cursor', chunkSize });
      expect(summaryOf(asyncOutcome), `async cursor in chunks of ${chunkSize} bytes`).toBe(cursorSummary);
    }
    const domSummary = await expectEveryApiToAgree(read, cursorSummary);
    expect(summaryOf(await read({ api: 'async-dom', chunkSize: 7 })), 'async-dom in chunks of 7 bytes').toBe(
      domSummary
    );
    // A string carries no encoding, so a document rejected for its bytes, or not decodable, has no string to compare.
    if ((!whole.accepted && whole.code?.startsWith('ENCODING_')) || !isDecodable(sourceOf(test.path).bytes)) return;
    expect(summaryOf(await read({ asText: true })), 'as a string').toBe(cursorSummary);
  });
});

describe('exemplar reads every suite document the same way with every API when it reads external entities', () => {
  it.each(tests)('%s', async (_id, test) => {
    const read = readerOf(test, 'external');
    const cursorSummary = summaryOf(await read());
    await expectEveryApiToAgree(read, cursorSummary);
    expect(summaryOf(await read({ api: 'async-cursor', chunkSize: 7 })), 'async cursor in chunks of 7 bytes').toBe(
      cursorSummary
    );
  });
});
