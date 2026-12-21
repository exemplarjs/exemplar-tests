import { readFileSync } from 'node:fs';
import path from 'node:path';
import { StreamReaderSync, XmlEventType } from 'stax-xml';
import { detectedEncoding } from '@exemplarjs/adapters';

/** What a test document must do, by the catalog's TYPE. */
export type TestType = 'valid' | 'invalid' | 'not-wf' | 'error';

/** Which external entities a test document needs. */
export type Entities = 'none' | 'general' | 'parameter' | 'both';

/** Whether a document has a document type declaration, read as UTF-16 when its byte-order mark says so, else as ASCII. */
function hasDoctype(file: string): boolean {
  const bytes = readFileSync(file);
  const encoding = detectedEncoding(bytes);
  return new TextDecoder(encoding?.startsWith('utf-16') ? encoding : 'latin1').decode(bytes).includes('<!DOCTYPE');
}

/** What catalog entries say wrongly of their documents, corrected; exceptions.md explains each. */
export const CATALOG_CORRECTIONS: Readonly<Record<string, { sections?: string; entities?: Entities }>> = {
  'ibm-invalid-P41-ibm41i02.xml': { sections: '3.3.2' },
  'o-p75pass1': { sections: '3' },
  'ibm-1-1-not-wf-P77-ibm77n13.xml': { entities: 'both' },
  'ibm-1-1-not-wf-P77-ibm77n14.xml': { entities: 'parameter' },
  'ibm-1-1-not-wf-P77-ibm77n15.xml': { entities: 'both' },
};

/** One entry of the XML Conformance Test Suite's catalog. */
export type XmltsTest = Readonly<ReturnType<typeof readTest>>;

/** The TEST element a reader is at as a test, corrected, with the defaults testcases.dtd declares; its files resolve against `base`. */
function readTest(reader: StreamReaderSync, base: string) {
  const attributeValue = (name: string): string | undefined => reader.attributeValue(name);
  const file = path.resolve(base, attributeValue('URI') ?? '');
  const id = attributeValue('ID') ?? '';
  const type = attributeValue('TYPE') as TestType;
  const output = attributeValue('OUTPUT');
  return {
    id,
    type,
    entities: (attributeValue('ENTITIES') ?? 'none') as Entities,
    recommendation: attributeValue('RECOMMENDATION') ?? 'XML1.0',
    version: attributeValue('VERSION'),
    editions: attributeValue('EDITION')?.trim().split(/\s+/),
    /** False for tests marked NAMESPACE="no". */
    namespaceAware: attributeValue('NAMESPACE') !== 'no',
    sections: attributeValue('SECTIONS') ?? '',
    /** The test document's absolute path. */
    path: file,
    /** The expected output's absolute path. */
    expectedOutput: output && path.resolve(base, output),
    /** For an invalid test, whether its document has a document type declaration. */
    hasDoctype: type === 'invalid' ? hasDoctype(file) : undefined,
    ...CATALOG_CORRECTIONS[id],
  };
}

/** Reads one catalog file, an external entity that may hold several elements; its tests resolve against its own location. */
function readCatalogFile(file: string): XmltsTest[] {
  const bytes = readFileSync(file);
  const encoding = detectedEncoding(bytes);
  const reader = new StreamReaderSync(bytes, {
    documentMode: 'fragment',
    namespaceAware: false,
    ...(encoding !== undefined && { encoding }),
  });
  const tests: XmltsTest[] = [];
  while (reader.next() !== null) {
    if (reader.eventType() === XmlEventType.START_ELEMENT && reader.name() === 'TEST') {
      tests.push(readTest(reader, path.dirname(file)));
    }
  }
  return tests;
}

/**
 * Reads every test of the suite unpacked at `root`, from the catalog files `xmlconf.xml` includes as external entities.
 * stax-xml reads them, not exemplar: the parser under test must not decide which tests it is checked by.
 */
export function readXmltsTests(root: string): XmltsTest[] {
  const master = readFileSync(path.join(root, 'xmlconf.xml'), 'utf8');
  const files = new Map<string, string>();
  for (const [, name = '', file = ''] of master.matchAll(/<!ENTITY\s+(\S+)\s+SYSTEM\s+"([^"]+)">/g))
    files.set(name, file);
  return [...master.matchAll(/&([\w.-]+);/g)].flatMap(([, name = '']) =>
    readCatalogFile(path.join(root, files.get(name) ?? ''))
  );
}
