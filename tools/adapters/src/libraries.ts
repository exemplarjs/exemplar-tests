import type { Adapter, XmlParser } from './adapter.ts';
import { createExemplarAdapter, createExemplarAsyncAdapter } from './exemplar.ts';
import { createFastXmlParserAdapter } from './fast-xml-parser.ts';
import { htmlparser2Adapter } from './htmlparser2.ts';
import { libxmljs4Adapter } from './libxmljs4.ts';
import { saxAdapter } from './sax.ts';
import { saxenAdapter } from './saxen.ts';
import { saxesAdapter } from './saxes.ts';
import { saxonHeAdapter } from './saxon-he.ts';
import { createSaxonJs2Adapter } from './saxon-js.ts';
import { staxXmlAdapter } from './stax-xml.ts';
import { txmlAdapter } from './txml.ts';
import { createXercesAdapter } from './xerces.ts';
import { createXmldomAdapter } from './xmldom.ts';

/** How each library's adapter is made, by name: each call gives one that shares no parser, builder, compiler or cache with an earlier one. */
export const ADAPTER_FACTORIES: Readonly<Record<string, () => Adapter>> = {
  exemplar: createExemplarAdapter,
  'exemplar-async': createExemplarAsyncAdapter,
  'fast-xml-parser': createFastXmlParserAdapter,
  // These make their parsers in each run, so one adapter serves every pass.
  htmlparser2: () => htmlparser2Adapter,
  libxmljs4: () => libxmljs4Adapter,
  sax: () => saxAdapter,
  saxen: () => saxenAdapter,
  saxes: () => saxesAdapter,
  'saxon-he': () => saxonHeAdapter,
  'saxon-js-2': createSaxonJs2Adapter,
  'stax-xml': () => staxXmlAdapter,
  txml: () => txmlAdapter,
  '@xmldom/xmldom': createXmldomAdapter,
};

/** How each parser the XML suite runs is made, by name: exemplar's, Saxon's, and Xerces, which exemplar is checked against. */
export const XML_PARSER_FACTORIES: Readonly<Record<string, () => XmlParser>> = {
  exemplar: createExemplarAdapter,
  'exemplar-async': createExemplarAsyncAdapter,
  'saxon-he': () => saxonHeAdapter,
  xerces: createXercesAdapter,
};
