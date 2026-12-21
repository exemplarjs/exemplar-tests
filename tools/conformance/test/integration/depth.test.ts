import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { XML_PARSER_FACTORIES, exemplarXPathAdapter } from '@exemplarjs/adapters';
import { Harness, sourceOf } from '@exemplarjs/test-common';
import { canonicalOf } from '../../src/canonical.ts';
import { factoryBelow } from '../../src/factory.ts';
import { createTempFolder } from '../helpers/folder.ts';

/** Elements nested deeper than exemplar, and the JDK from version 24, allow by default. */
const DEPTH = 1000;
const NESTED = `${'<a>'.repeat(DEPTH)}${'</a>'.repeat(DEPTH)}`;

describe('elements nested 1,000 deep', () => {
  it.each(Object.entries(XML_PARSER_FACTORIES))('are read by %s', async (_name, factory) => {
    using folder = createTempFolder({ 'nested.xml': NESTED });
    const source = sourceOf(path.join(folder.path, 'nested.xml'));
    expect(await factory().parse(source, 'external', 'first', { root: folder.path })).toMatchObject({ accepted: true });
  });

  it("are read by the JDK's DOM", async () => {
    using folder = createTempFolder({ 'nested.xml': NESTED });
    expect(await new Harness('xml.JdkHarness').ask('ids', '', path.join(folder.path, 'nested.xml'))).toEqual({
      ids: [],
    });
  });

  it("are read by exemplar's cursor and by XPath", async () => {
    expect(canonicalOf(factoryBelow('/'), NESTED)).toHaveProperty('canonical');
    const document = await exemplarXPathAdapter.parseDocument(NESTED, 'file:///nested.xml');
    expect(
      exemplarXPathAdapter.evaluateString('count(//a)', { contextItem: document, variables: {}, namespaces: {} })
    ).toBe(`${DEPTH}`);
  });
});
