import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { canonicalize } from '@exemplarjs/canonical';
import { cjkDecoders } from '@exemplarjs/encodings-cjk';
import { EventType, XMLInputFactory } from '@exemplarjs/xml';
import { suiteRoot } from '../../../src/suites.ts';

const japanese = path.join(await suiteRoot('xmlts'), 'japanese');
const factory = new XMLInputFactory({ decoders: cjkDecoders, errorHandler: { error: () => undefined } });

/** A document's canonical form, read in chunks of one size so that sequences split across chunks. */
function read(bytes: Uint8Array, chunkSize: number): string {
  const chunks = function* () {
    for (let i = 0; i < bytes.length; i += chunkSize) yield bytes.subarray(i, i + chunkSize);
  };
  const reader = factory.createStreamReader(chunks());
  expect(reader.eventType()).toBe(EventType.START_DOCUMENT);
  return canonicalize(reader, { method: 'suite-first' });
}

describe("the suite's Japanese documents read in each encoding as their copies in Unicode do", () => {
  it.each(['pr-xml', 'weekly'])('%s', (name) => {
    const utf8 = readFileSync(path.join(japanese, `${name}-utf-8.xml`));
    const expected = read(utf8, utf8.length);
    for (const encoding of ['euc-jp', 'shift_jis', 'iso-2022-jp']) {
      const bytes = readFileSync(path.join(japanese, `${name}-${encoding}.xml`));
      for (const chunkSize of [bytes.length, 7, 1])
        expect(read(bytes, chunkSize), `${encoding} in chunks of ${chunkSize}`).toBe(expected);
    }
    // The UTF-16 copies were made with each CRLF turned into two LFs, so they are compared with each other.
    const bigEndian = readFileSync(path.join(japanese, `${name}-utf-16.xml`));
    const littleEndian = readFileSync(path.join(japanese, `${name}-little-endian.xml`));
    expect(read(littleEndian, 7)).toBe(read(bigEndian, bigEndian.length));
  });
});
