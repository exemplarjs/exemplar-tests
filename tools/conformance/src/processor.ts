import { XML_PARSER_FACTORIES, saxonJs2XPathAdapter, xmllintVersion } from '@exemplarjs/adapters';
import { javaVersion, saxonVersion } from '@exemplarjs/test-common';
import type { ProcessorResults } from './records.ts';
import { SAXON_HE } from './saxon-he.ts';

/** The JDK's key among the processors. */
export const JDK = 'jdk';

/** The names of the processors whose key is not their name, as column headings. */
const TITLES: Readonly<Record<string, string>> = {
  'exemplar-async': 'exemplar (async)',
  [JDK]: 'JDK',
  [SAXON_HE]: 'Saxon-HE',
  'saxon-js-2': 'Saxon-JS 2',
  xerces: 'Xerces',
};

/** How the processors that are not XML parsers, or know their own version better, give it. */
const VERSIONS: Readonly<Record<string, () => string>> = {
  [JDK]: javaVersion,
  [SAXON_HE]: saxonVersion,
  libxml2: xmllintVersion,
  'saxon-js-2': () => saxonJs2XPathAdapter.version,
};

/** A processor's name as a column heading, and its version. */
export function titleAndVersion(processor: string): Pick<ProcessorResults, 'title' | 'version'> {
  const version = VERSIONS[processor]?.() ?? XML_PARSER_FACTORIES[processor]?.().version;
  if (version === undefined) throw new Error(`Unknown processor ${processor}`);
  return { title: TITLES[processor] ?? processor, version };
}
