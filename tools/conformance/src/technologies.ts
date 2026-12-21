import type { Output } from './records.ts';
import { EXEMPLAR } from './report/differences.ts';
import { firstDifference, xmlDifference } from './report/xml-differences.ts';

/** One technology the report covers: its suite, its processors and how its results are laid out. */
export interface Technology {
  /** The key its results are kept under, as `known-differences.json` names it. */
  readonly id: string;
  readonly title: string;
  /** The suite, as the report names it. */
  readonly suite: string;
  /** exemplar's own processors: exemplar, and for XPath its asynchronous evaluator too. */
  readonly exemplar: readonly string[];
  /** The Java processor exemplar's outputs are held to, which a quick run covers beside exemplar. */
  readonly reference: string;
  /** The processors a full run covers beside those. */
  readonly others?: readonly string[];
  /** Whether exemplar's failures must be listed in `expected-failures.json`, and its differences from the reference explained. */
  readonly ratcheted: boolean;
  /** Whether its tests expect no result of their own, so that any difference from the reference is to look into; run only when it is named. */
  readonly comparedOnly?: boolean;
  /** The heading of the group column: what a group is called; a category is called a category. */
  readonly groupHeading: string;
  /** The categories' names, by the folder or key the suite gives each; one without a name is shown by its key. */
  readonly categories: Readonly<Record<string, string>>;
  /** True when each category has a page of its own; false when the technology's page holds them all. */
  readonly paged: boolean;
  /** The name a test is listed under in `expected-failures.json`, `disputed-tests.json` and `known-differences.json`. */
  keyOf(test: { readonly category: string; readonly name: string }): string;
  /** Why two outputs with the same verdict differ. */
  explain(left: Output, right: Output, names: readonly [string, string]): string;
}

/** How two texts that are not XML differ. */
function textDifference(left: Output, right: Output, names: readonly [string, string]): string {
  return `Different results. ${firstDifference(left.text ?? '', right.text ?? '', names)}`;
}

/** The defaults most technologies share: exemplar alone, its failures listed, one page grouped by kind of test, text outputs and tests listed by name. */
const TECHNOLOGY_DEFAULTS = {
  exemplar: ['exemplar'],
  ratcheted: true,
  groupHeading: 'Kind of test',
  paged: false,
  keyOf: (test: { readonly name: string }) => test.name,
  explain: textDifference,
};

/** The defaults the suites made of test sets share: both of exemplar's processors, a page for each category, and XML outputs. */
const TEST_SET_DEFAULTS = {
  ...TECHNOLOGY_DEFAULTS,
  exemplar: ['exemplar', 'exemplar-async'],
  reference: 'saxon-he',
  others: ['saxon-js-2'],
  groupHeading: 'Test set',
  paged: true,
  explain: xmlDifference,
};

/** The technologies, in the order the landing page lists them. */
export const TECHNOLOGIES: readonly Technology[] = [
  {
    ...TECHNOLOGY_DEFAULTS,
    id: 'xmlts',
    title: 'XML',
    suite: 'W3C XML Conformance Test Suite (xmlts20130923)',
    reference: 'xerces',
    categories: {
      xmltest: 'James Clark (XMLTEST)',
      japanese: 'Fuji Xerox (Japanese documents)',
      sun: 'Sun Microsystems',
      oasis: 'OASIS and NIST',
      ibm: 'IBM',
      'eduni errata-2e': 'University of Edinburgh: XML 1.0 second edition errata',
      'eduni errata-3e': 'University of Edinburgh: XML 1.0 third edition errata',
      'eduni errata-4e': 'University of Edinburgh: XML 1.0 fourth edition errata',
      'eduni xml-1.1': 'University of Edinburgh: XML 1.1',
      'eduni namespaces': 'University of Edinburgh: Namespaces in XML',
      'eduni misc': 'University of Edinburgh: miscellaneous',
    },
  },
  {
    ...TECHNOLOGY_DEFAULTS,
    id: 'dom',
    title: 'DOM',
    suite: 'W3C DOM Conformance Test Suite, Core, Levels 1 to 3',
    reference: 'jdk',
    groupHeading: 'Interface',
    categories: {
      'level1/core': 'DOM Level 1 Core',
      'level2/core': 'DOM Level 2 Core',
      'level3/core': 'DOM Level 3 Core',
    },
    keyOf: (test) => `${test.category}/${test.name}`,
  },
  {
    ...TECHNOLOGY_DEFAULTS,
    id: 'xinclude',
    title: 'XInclude',
    suite: 'W3C XInclude Test Suite (XIncl20060927)',
    reference: 'jdk',
    categories: {
      nist: 'NIST',
      harold: 'Elliotte Rusty Harold',
      eduni: 'University of Edinburgh',
      fourthought: 'Fourthought',
      imaq: 'Imaq',
    },
    explain: xmlDifference,
  },
  {
    ...TECHNOLOGY_DEFAULTS,
    id: 'xml-id',
    title: 'xml:id',
    suite: 'W3C xml:id Test Suite',
    reference: 'jdk',
    categories: { 'xml:id': 'All tests' },
  },
  {
    ...TEST_SET_DEFAULTS,
    id: 'qt3',
    title: 'XPath',
    suite: 'W3C QT3 test suite, run as XPath 3.1',
    categories: {
      fn: 'Functions',
      op: 'Operators',
      prod: 'Grammar productions',
      math: 'Math functions',
      map: 'Map functions',
      array: 'Array functions',
      xs: 'Schema type constructors',
      ser: 'Serialization',
      misc: 'Miscellaneous',
      app: 'Applications and use cases',
    },
  },
  {
    ...TEST_SET_DEFAULTS,
    id: 'xslt30',
    title: 'XSLT',
    suite: 'W3C XSLT 3.0 test suite',
    ratcheted: true,
    categories: {
      attr: 'Attributes',
      decl: 'Declarations',
      insn: 'Instructions',
      fn: 'Functions',
      expr: 'Expressions',
      type: 'Types',
      misc: 'Miscellaneous',
      strm: 'Streaming',
      sandp: 'Streamability analysis (sweep and posture)',
    },
  },
  {
    ...TECHNOLOGY_DEFAULTS,
    id: 'c14n',
    title: 'Canonical XML',
    suite: "The XML suite's well-formed XML 1.0 documents, by each method",
    reference: 'libxml2',
    comparedOnly: true,
    categories: {
      c14n: 'Canonical XML 1.0',
      c14n11: 'Canonical XML 1.1',
      'exc-c14n': 'Exclusive XML Canonicalization',
    },
  },
  {
    ...TECHNOLOGY_DEFAULTS,
    id: 'catalog',
    title: 'XML Catalogs',
    suite: 'Lookups in catalogs written for this comparison',
    reference: 'jdk',
    comparedOnly: true,
    categories: {},
  },
];

/** The processors a full run covers for a technology, by key, in column order. */
export function processorsOf({ exemplar, reference, others = [] }: Technology): string[] {
  return [...exemplar, reference, ...others];
}

/** The processors a run covers for a technology: those named, exemplar bringing all of exemplar's; else every one with `all`, or exemplar's and the reference. */
export function processorsToRun(
  technology: Technology,
  requested: readonly string[] | undefined,
  { all }: { readonly all: boolean }
): readonly string[] {
  if (requested === undefined) return all ? processorsOf(technology) : [...technology.exemplar, technology.reference];
  const available = processorsOf(technology);
  const named = requested.flatMap((processor) => (processor === EXEMPLAR ? technology.exemplar : [processor]));
  return [...new Set(named)].filter((processor) => available.includes(processor));
}

/** A technology by id. */
export function technologyOf(id: string): Technology {
  const found = TECHNOLOGIES.find((each) => each.id === id);
  if (found === undefined)
    throw new Error(`Unknown technology ${id}; choose from ${TECHNOLOGIES.map((each) => each.id).join(', ')}`);
  return found;
}

/** A category's name as the report shows it. */
export function categoryTitle(technology: Technology, category: string): string {
  return technology.categories[category] ?? category;
}
