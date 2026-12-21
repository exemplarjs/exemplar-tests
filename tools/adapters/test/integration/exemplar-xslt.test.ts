import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { Input } from '../../src/adapter.ts';
import { createExemplarAdapter } from '../../src/exemplar.ts';

/** A stylesheet dataset and a document dataset side by side, as the bench keeps them. */
const root = mkdtempSync(path.join(tmpdir(), 'exemplar-xslt-'));
const stylesheetRoot = path.join(root, 'stylesheets');
const documentRoot = path.join(root, 'documents');

/** Writes a file below the fixture's root. */
function write(relativePath: string, text: string): string {
  const file = path.join(root, relativePath);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
  return file;
}

const STYLESHEET_ATTRIBUTES = 'xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="3.0"';
const catalog = write(
  'stylesheets/catalog.xml',
  '<catalog xmlns="urn:oasis:names:tc:entity:xmlns:xml:catalog"><rewriteURI uriStartString="plugin:base:" rewritePrefix="base/"/></catalog>'
);
write(
  'stylesheets/base/words.xsl',
  `<xsl:stylesheet ${STYLESHEET_ATTRIBUTES}><xsl:variable name="greeting" select="doc('plugin:base:words.xml')/words/@hello"/></xsl:stylesheet>`
);
write('stylesheets/base/words.xml', '<words hello="hello"/>');
const stylesheet = write(
  'stylesheets/main.xsl',
  `<xsl:stylesheet ${STYLESHEET_ATTRIBUTES}><xsl:import href="plugin:base:words.xsl"/>
  <xsl:template match="/"><p><xsl:value-of select="$greeting, doc(resolve-uri('../glossary/term.xml', base-uri(/)))/term"/></p></xsl:template>
</xsl:stylesheet>`
);
write('documents/glossary/term.xml', '<term>world</term>');
const document = write('documents/topics/topic.xml', '<topic/>');

/** The input the bench gives an XSLT workload for the document, with or without the catalog. */
function input(catalog?: string): Input {
  return {
    path: document,
    bytes: readFileSync(document),
    stylesheet,
    stylesheetRoot,
    documentRoot,
    ...(catalog !== undefined && { catalog }),
  };
}

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('exemplar XSLT workloads', () => {
  it('resolve plugin URIs through the catalog and read documents below the document root', async () => {
    const adapter = createExemplarAdapter();
    const prepared = await adapter.prepare?.('xslt-html', input(catalog));
    // The result is `<p>hello world</p>`, 18 characters long.
    expect(await adapter.run('xslt-html', input(catalog), prepared)).toBe('<p>hello world</p>'.length);
  });

  it('cannot import a plugin URI without the catalog', async () => {
    const adapter = createExemplarAdapter();
    await expect(async () => adapter.prepare?.('xslt-html', input())).rejects.toThrow(
      /plugin:base:words.xsl cannot be read/
    );
  });
});
