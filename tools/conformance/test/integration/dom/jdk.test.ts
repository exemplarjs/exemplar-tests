import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Harness } from '@exemplarjs/test-common';
import { jdkPlatform } from '../../../src/dom/jdk.ts';
import type { Attributes, DomPlatform } from '../../../src/dom/test-pages.ts';
import { TimedOutError } from '../../../src/workers.ts';
import { createTempFolder } from '../../helpers/folder.ts';

const XHTML_PUBLIC_ID = '-//W3C//DTD XHTML 1.0 Strict//EN';

/** The members of a document the test uses. */
interface Document {
  readonly domConfig: { setParameter(name: string, value: unknown): void };
  readonly documentElement: { readonly nodeName: string; readonly firstChild: { nodeValue: string } };
  normalizeDocument(): void;
}

/** Removing the namespace declaration its DTD defaults is a loop the JDK never leaves. */
const INFINITE_LOOP_XML = `<!DOCTYPE r [<!ATTLIST r xmlns CDATA 'urn:d'>]><r/>`;

/** Loads a file with namespaces. */
function load(platform: DomPlatform, folder: string, name: string): Document {
  return platform.load(path.join(folder, name), { namespaceAware: true } as Attributes) as Document;
}

describe('the JDK', () => {
  it('reads the DTD a document names, not its own copy of a well-known one', async () => {
    using folder = createTempFolder({
      'own.dtd': `<!ATTLIST r from CDATA 'own'>`,
      'document.xml': `<!DOCTYPE r PUBLIC "${XHTML_PUBLIC_ID}" "own.dtd"><r/>`,
    });
    const answer = await new Harness('xml.JdkHarness').ask('xml', '', path.join(folder.path, 'document.xml'));
    expect(answer).toEqual({ xml: '<r from="own"/>' });
  });

  it('is restarted after a test that times out', () => {
    using folder = createTempFolder({ 'loop.xml': INFINITE_LOOP_XML });
    const platform = jdkPlatform(1);
    const document = load(platform, folder.path, 'loop.xml');
    document.domConfig.setParameter('namespace-declarations', false);
    expect(() => document.normalizeDocument()).toThrow('The DOM bridge stopped');
    expect(() => platform.afterTest?.()).toThrow(new TimedOutError(1));
    expect(load(platform, folder.path, 'loop.xml').documentElement.nodeName).toBe('r');
    expect(() => platform.afterTest?.()).not.toThrow();
    platform.close();
  });

  it('is restarted after a test that times out inside a callback from the JDK', () => {
    using folder = createTempFolder({ 'loop.xml': INFINITE_LOOP_XML, 'cdata.xml': '<r><![CDATA[a]]></r>' });
    const platform = jdkPlatform(1);
    const loopDocument = load(platform, folder.path, 'loop.xml');
    const cdataDocument = load(platform, folder.path, 'cdata.xml');
    loopDocument.domConfig.setParameter('namespace-declarations', false);
    const cdata = cdataDocument.documentElement.firstChild;
    // Splitting a CDATA section is reported to the handler.
    cdata.nodeValue = 'a]]>b';
    cdataDocument.domConfig.setParameter('error-handler', {
      handleError() {
        loopDocument.normalizeDocument();
        return true;
      },
    });
    expect(() => cdataDocument.normalizeDocument()).toThrow(/bridge stopped|EPIPE/);
    expect(() => platform.afterTest?.()).toThrow(TimedOutError);
    expect(load(platform, folder.path, 'cdata.xml').documentElement.nodeName).toBe('r');
    platform.close();
  });
});
