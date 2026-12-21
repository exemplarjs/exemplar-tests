import { describe, expect, it } from 'vitest';
import { exemplarAdapter } from '@exemplarjs/adapters';
import { ATTRIBUTES_PER_ELEMENT, TEXT_PROBABILITY, generateSyntheticDocument } from '../../src/synthetic.ts';

/** The elements a document is generated with. */
const ELEMENTS = 5000;

/** How far the generated document's shares may stray from those the report states for it. */
const TOLERANCE = 0.1;

describe('the synthetic documents', () => {
  const document = generateSyntheticDocument(ELEMENTS);

  it('are the same bytes every time, so that every run reads the same document', () => {
    expect(generateSyntheticDocument(ELEMENTS)).toBe(document);
  });

  it('are well-formed, with the number of elements asked for', async () => {
    const source = { bytes: new TextEncoder().encode(document), systemId: 'file:///synthetic.xml' };
    expect(await exemplarAdapter.parse(source, 'standalone', 'first', {})).toMatchObject({ accepted: true });
    expect(document.match(/<[a-z]/g)).toHaveLength(ELEMENTS);
  });

  it('have the shape the report states: its attributes per element, and its share of elements with text', () => {
    const attributes = document.match(/ a\d+="/g)?.length ?? 0;
    const textRuns = document.match(/>[^<\s][^<]*</g)?.length ?? 0;
    expect(Math.abs(attributes / ELEMENTS - ATTRIBUTES_PER_ELEMENT)).toBeLessThan(TOLERANCE);
    expect(Math.abs(textRuns / ELEMENTS - TEXT_PROBABILITY)).toBeLessThan(TOLERANCE);
  });
});
