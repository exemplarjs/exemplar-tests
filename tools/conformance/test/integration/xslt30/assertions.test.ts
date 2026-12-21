import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { XdmDocumentBuilder } from '@exemplarjs/xdm';
import { readText } from '../../../src/test-sets/catalog.ts';
import { xmlEqual } from '../../../src/xml-compare.ts';
import { EMPTY_ELEMENT, type XmlElement } from '../../../src/xml-element.ts';
import { JUDGES } from '../../../src/xslt30/assertions.ts';
import type { XsltTest } from '../../../src/xslt30/catalog.ts';
import type { XsltResult } from '../../../src/xslt30/result.ts';
import { createTempFolder } from '../../helpers/folder.ts';

describe('assert-xml', () => {
  it('ignores prefixes for a test that expects one the processor invents, and for no other', () => {
    const assertion = { ...EMPTY_ELEMENT, text: '<p_0:a xmlns:p_0="urn:x"/>' };
    const result = {
      document: () => new XdmDocumentBuilder().parse('<ns1:a xmlns:ns1="urn:x"/>'),
    } as unknown as XsltResult;
    const markOf = (name: string) =>
      JUDGES['assert-xml']?.(assertion, result, { name, testSetURI: 'file:///s.xml' } as XsltTest).mark;
    expect(markOf('namespace-2614')).toBe('pass');
    expect(markOf('namespace-2613')).toBe('fail');
  });

  it('lets XML whitespace between child elements differ, and no other character', () => {
    const options = { ignoreLayout: true };
    expect(xmlEqual('<p><a/><b/></p>', '<p>\n  <a/>\n  <b/>\n</p>', options)).toBe(true);
    expect(xmlEqual('<p><a/><b/></p>', '<p><a/>\u00A0<b/></p>', options)).toBe(false);
  });

  it('reads an expected result without its byte order mark', () => {
    using folder = createTempFolder({ 'expected.out': '\uFEFF<p/>' });
    const assertion = { attributes: new Map([['file', 'expected.out']]), text: '' } as unknown as XmlElement;
    const testSet = path.join(folder.path, 'set.xml');
    expect(readText(assertion, pathToFileURL(testSet).href)).toBe('<p/>');
  });
});
