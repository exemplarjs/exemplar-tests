import { fc } from '@fast-check/vitest';

/** Bytes a decoder reads specially: DEL, a UTF-8 continuation byte, a two-byte lead, and UTF-16's byte order mark. */
const DEL = 0x7f;
const CONTINUATION = 0x80;
const TWO_BYTE_LEAD = 0xc3;
const UTF16_BOM_HIGH = 0xfe;
const UTF16_BOM_LOW = 0xff;

/** The byte order mark, whose UTF-8 bytes a decoder reads specially too. */
const BYTE_ORDER_MARK = '\uFEFF';

/** Bytes that mean something to an XML parser, or to a decoder. */
const SIGNIFICANT_BYTES = [
  // eslint-disable-next-line prefer-code-point -- ASCII characters
  ...Array.from('<>&;"\'/!?[]-=: \t\n\r#%xa', (character) => character.charCodeAt(0)),
  0,
  DEL,
  CONTINUATION,
  TWO_BYTE_LEAD,
  ...new TextEncoder().encode(BYTE_ORDER_MARK),
  UTF16_BOM_HIGH,
  UTF16_BOM_LOW,
];

const byte = fc.oneof(fc.constantFrom(...SIGNIFICANT_BYTES), fc.integer({ min: 0, max: 255 }));
const offset = fc.nat();
const length = fc.integer({ min: 1, max: 16 });

const inserted = fc.array(byte, { minLength: 1, maxLength: 4 });

/** One change to a document's bytes, of any kind; positions wrap around the document's length. */
const mutation = fc.oneof(
  fc.record({ kind: fc.constant('flip' as const), offset, bit: fc.integer({ min: 0, max: 7 }) }),
  fc.record({ kind: fc.constant('replace' as const), offset, byte }),
  fc.record({ kind: fc.constant('insert' as const), offset, bytes: inserted }),
  fc.record({ kind: fc.constant('delete' as const), offset, length }),
  fc.record({ kind: fc.constant('duplicate' as const), offset, length }),
  fc.record({ kind: fc.constant('truncate' as const), offset })
);

/** One change to a document's bytes. */
export type Mutation = typeof mutation extends fc.Arbitrary<infer Change> ? Change : never;

/** One to three mutations, as fast-check generates and shrinks them. */
export const mutations: fc.Arbitrary<Mutation[]> = fc.array(mutation, { minLength: 1, maxLength: 3 });

/** What a mutation does at its position: how many bytes it takes away, and the bytes it puts there. */
function changeAt(
  bytes: Uint8Array,
  offset: number,
  mutation: Mutation
): [removed: number, inserted: ArrayLike<number>] {
  switch (mutation.kind) {
    case 'flip': {
      return [1, [(bytes[offset] as number) ^ (1 << mutation.bit)]];
    }
    case 'replace': {
      return [1, [mutation.byte]];
    }
    case 'insert': {
      return [0, mutation.bytes];
    }
    case 'delete': {
      return [mutation.length, []];
    }
    case 'duplicate': {
      return [0, bytes.subarray(offset, offset + mutation.length)];
    }
    case 'truncate': {
      return [bytes.length, []];
    }
  }
}

/** Applies one mutation to a copy of the bytes. */
function apply(bytes: Uint8Array, mutation: Mutation): Uint8Array {
  const offset = mutation.offset % (bytes.length + 1);
  const [removed, inserted] = changeAt(bytes, offset, mutation);
  // At the end there is no byte to take away or change.
  if (removed > 0 && offset === bytes.length) return bytes;
  return Buffer.concat([bytes.subarray(0, offset), Uint8Array.from(inserted), bytes.subarray(offset + removed)]);
}

/** A document's bytes with mutations applied in order. */
export function mutate(bytes: Uint8Array, mutationList: readonly Mutation[]): Uint8Array {
  let mutated = bytes;
  for (const mutation of mutationList) mutated = apply(mutated, mutation);
  return mutated;
}
