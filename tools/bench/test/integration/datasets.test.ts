import { mkdtempDisposableSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createInventory } from '../../src/datasets.ts';

/** Documents by file name: one the parsers read alike, one that is malformed, and one each parser reads in its own way. */
const DOCUMENTS = {
  'alike.xml': '<!DOCTYPE a [<!ENTITY b "text">]><a>&b;</a>',
  'malformed.xml': '<a>',
  // An entity declared after a parameter entity that is not read, which exemplar ignores (XML §5.1) and Xerces applies.
  'unread-entity.xml': '<!DOCTYPE a [<!ENTITY % p SYSTEM "p.ent"> %p; <!ENTITY b "text">]><a>&b;</a>',
};

describe('the inventory of a dataset', () => {
  it('leaves out documents Xerces rejects, and those it reads differently from exemplar', async () => {
    using directory = mkdtempDisposableSync(path.join(tmpdir(), 'inventory-'));
    for (const [name, text] of Object.entries(DOCUMENTS)) writeFileSync(path.join(directory.path, name), text);
    const inventory = await createInventory(Object.keys(DOCUMENTS), {
      configuration: 'standalone',
      directory: directory.path,
    });
    expect(inventory.documents).toEqual(['alike.xml']);
    expect(inventory.rejected).toEqual([
      { document: 'malformed.xml', error: expect.stringContaining('must start and end within the same entity') },
      { document: 'unread-entity.xml', error: expect.stringContaining('Xerces reads it differently from exemplar') },
    ]);
  });
});
