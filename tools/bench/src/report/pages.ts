import type { Workload } from '@exemplarjs/adapters';
import type { BenchReport } from '../report.ts';
import { axesTable, stylesheetsTable } from './extras.ts';

/** One test on a page: a workload's results as a chart and a table, with what it does. */
export interface Test {
  readonly workload: Workload;
  /** What its numbers count: expressions or stylesheets compiled per second, memory held, or without it input read per second. */
  readonly unit?: 'compile-rate' | 'memory';
  readonly title: string;
  /** The test's name in the overview chart. */
  readonly shortTitle: string;
  readonly about: string;
  /** What the chart's values are, under its title, when not those of most tests of its unit. */
  readonly subtitle?: string;
}

/** A page of the report for one kind of library: what it compares, each test, and how the tests work. */
export interface FeaturePage {
  readonly file: string;
  readonly title: string;
  /** What the page covers, on the overview page. */
  readonly summary: string;
  readonly intro: string;
  /** What each library is, as this page compares it. */
  readonly libraries: Readonly<Record<string, string>>;
  readonly tests: readonly Test[];
  /** Sections that are not a test of their own, shown before or after the tests. */
  readonly before?: (report: BenchReport) => string;
  readonly after?: (report: BenchReport) => string;
  /** How the tests work, a point per entry. */
  readonly method: readonly string[];
}

/** What the charts of most tests show, by unit. */
const SPEED_SUBTITLE = 'MB of input per second, on the documents each library read correctly. Higher is better.';
const MEMORY_SUBTITLE = 'MB in use with every tree kept at once. Lower is better.';

/** The subtitle of a test's chart: what its values are. */
export function chartSubtitle({ subtitle, unit }: Test): string {
  return subtitle ?? (unit === 'memory' ? MEMORY_SUBTITLE : SPEED_SUBTITLE);
}

/** The file of a test's chart in `reports/charts`. */
export function chartFile({ workload, unit }: Test): string {
  return `${workload}${unit === 'memory' ? '-memory' : ''}.svg`;
}

const READING: FeaturePage = {
  file: 'reading.md',
  title: 'Reading and writing XML',
  summary: 'streaming parsers reading from memory and from files, many small documents, a large DTD, and writing XML.',
  intro:
    'This page compares streaming parsers: libraries that report a document as they parse it, without building a tree. exemplar is timed through its cursor, its pull API. The DTD test also times libxmljs4, the one other library here that reads DTDs.',
  libraries: {
    exemplar: 'Pull parser: the cursor',
    htmlparser2: 'Push parser, run in XML mode',
    libxmljs4: 'Node bindings for libxml2, the C library; DTD test only',
    sax: 'Push parser',
    saxen: 'Push parser',
    saxes: 'Push parser',
    'stax-xml': 'Pull parser, with a writer',
  },
  tests: [
    {
      workload: 'read',
      title: 'Reading a document in memory',
      shortTitle: 'Reading',
      about:
        'Each library reads every element name, attribute name and value, and all text, fully decoded, from a document whose bytes are already in memory.',
    },
    {
      workload: 'stream',
      title: 'Streaming from a file',
      shortTitle: 'Streaming from a file',
      about: 'The same reading, from a file read in 64 KB chunks. Each library decodes the bytes itself.',
    },
    {
      workload: 'small',
      title: 'Many small documents',
      shortTitle: 'Small documents',
      about:
        'The same reading, over only the documents of 2–20 KB in a dataset. With small documents, the fixed cost of starting each parse counts for more.',
    },
    {
      workload: 'dtd',
      title: 'Reading a large DTD',
      shortTitle: 'Reading a DTD',
      about:
        "Each library reads a one-element document whose DTD is DocBook 5.0 with its entity sets: 2.3 MB of declarations, read from files. Nearly all the time goes to the DTD, and the speed counts the DTD's bytes with the document's.",
    },
    {
      workload: 'write',
      title: 'Writing XML',
      shortTitle: 'Writing',
      about: 'Each library writes a document out as text, to a string, from its own events, read before timing.',
      subtitle: 'MB of input written per second. Higher is better.',
    },
  ],
  method: [
    "**What is read.** Every element's local name, every attribute's local name and value, text and CDATA inside the root element, and processing instructions. Namespace declarations are left out. Each library adds up the lengths of what it read, and its total must equal exemplar's, or the document counts as read wrongly.",
    "**Input.** For reading from memory and for small documents, every library starts from the document's bytes, already in memory: exemplar and stax-xml parse them, and the push parsers, which take only strings, decode them with `TextDecoder` inside the timing, as a program that has read a file must. For streaming, every library reads the file as Node streams it, in 64 KB chunks: exemplar through its async reader, as its guide reads files, stax-xml through its async reader, and the push parsers, which take strings, through each chunk decoded by the encoding the document declares.",
    '**Settings.** Each library runs with its own defaults, except where they would give wrong data, and with namespace processing on wherever it has it, as exemplar does by default. htmlparser2 has no namespace processing. sax runs in strict mode and stax-xml in document mode.',
    '**Small documents** come from the datasets that have many of them: the FreeBSD documentation and the OpenStack manuals.',
    '**The DTD test** reads the DTD and its entity files from beside the document. exemplar reads through its cursor with a file resolver, under its default limits. libxmljs4 reads through `parseXml` with DTD loading on, which builds a tree, as its SAX parser does not read DTDs; a tree of one element costs next to nothing beside the DTD. The document is read 20 times, as separate copies, so that V8 has the parses it needs to optimize.',
    "**Writing** times exemplar's event writer and stax-xml's writer, each writing the events its own reader gave.",
  ],
};

const TREES: FeaturePage = {
  file: 'trees.md',
  title: 'Building trees',
  summary: 'parsing into a DOM or another tree, and the memory the trees hold.',
  intro:
    'This page compares libraries that parse a whole document into a tree in memory. exemplar is timed building its DOM. The XDM trees that XPath and XSLT run on are compared on the [XPath](xpath.md) page.',
  libraries: {
    exemplar: 'DOM',
    'fast-xml-parser': 'Plain JavaScript objects',
    libxmljs4: 'Node bindings for libxml2, the C library',
    txml: 'Plain JavaScript objects',
    '@xmldom/xmldom': 'DOM',
  },
  tests: [
    {
      workload: 'tree',
      title: 'Building a tree',
      shortTitle: 'Building a tree',
      about:
        "Each library parses each document into its own kind of tree, from the document's bytes in memory; those that take only strings decode them inside the timing.",
    },
    {
      workload: 'tree',
      unit: 'memory',
      title: 'Memory the trees hold',
      shortTitle: 'Tree memory',
      about:
        "The memory in use once every document's tree is built and all of them are kept, in MB and, in brackets, as a multiple of the documents' size. A library that read only part of a dataset holds fewer trees, so its figure is marked ‡ as its speed would be.",
    },
  ],
  method: [
    "**Output check.** Each library's tree is written out in a canonical form and compared with exemplar's before timing.",
    '**Settings.** txml keeps whitespace and decodes entities; fast-xml-parser keeps attributes, their order and their values as written; libxml2 replaces entities and applies the attribute defaults that the internal subset declares, as the XML specification asks.',
    "**Memory** is measured after a forced garbage collection, with every tree held, each built from the document's bytes as when timed, so text a library decodes and a tree keeps hold of counts against it: the JavaScript heap, the native memory V8 is told of, and the native memory a library reports itself, as libxmljs4 does. The figure is the least of the rounds.",
  ],
};

const XPATH: FeaturePage = {
  file: 'xpath.md',
  title: 'XPath',
  summary: 'building XDM trees, running and compiling XPath queries, and walking the tree axis by axis.',
  intro:
    'This page compares XPath processors. XPath runs on an XDM tree, the data model XPath, XSLT and XQuery share; exemplar builds a compact, read-only XDM tree designed for querying. Saxon-HE runs in Java and is shown as a reference.',
  libraries: {
    exemplar: 'XDM tree and XPath 3.1',
    'saxon-js-2': 'XDM tree, XPath 3.1 and XSLT 3.0, for JavaScript',
    'saxon-he': 'XPath 3.1 and XSLT 3.0 in Java, timed in its own JVM',
  },
  tests: [
    {
      workload: 'xdm',
      title: 'Building an XDM tree',
      shortTitle: 'Building an XDM tree',
      about:
        "Each library parses each document into its XDM tree from the document's bytes in memory; Saxon-JS, which takes only strings, decodes them inside the timing.",
    },
    {
      workload: 'xdm',
      unit: 'memory',
      title: 'Memory the XDM trees hold',
      shortTitle: 'XDM tree memory',
      about:
        "The memory in use once every document's XDM tree is built and all of them are kept, in MB and, in brackets, as a multiple of the documents' size. For Saxon-HE it is the Java heap its trees hold.",
    },
    {
      workload: 'xpath',
      title: 'Running XPath queries',
      shortTitle: 'XPath queries',
      about:
        "Each library runs a set of queries over every document, parsed before timing: XMark's own queries on XMark, and a general set on the other datasets.",
      subtitle: 'MB of documents queried per second, on the documents each library read correctly. Higher is better.',
    },
    {
      workload: 'compile',
      unit: 'compile-rate',
      title: 'Compiling XPath',
      shortTitle: 'Compiling XPath',
      about:
        "Each library compiles each of the dataset's queries 200 times, every copy made unique so that no cache can answer, and runs each once over a one-element document.",
      subtitle: 'Expressions compiled and run per second. Higher is better.',
    },
    {
      workload: 'axes',
      title: 'Walking the tree',
      shortTitle: 'Walking the tree',
      about:
        'On XMark, each library runs 64 short queries one at a time: every axis, positions, predicates, unions and string values, and checks that need only part of a path, such as `exists()` and `count()`. The per-query times follow the chart.',
      subtitle: 'MB of documents walked per second. Higher is better.',
    },
  ],
  after: axesTable,
  method: [
    '**Trees first.** Each library parses every document into its own tree before timing, then runs the queries through its documented evaluation call. An index a library builds on a tree when first asked, such as one of elements by name, is built again in each timed pass.',
    "**The queries** are in [xpath-queries.ts](../../adapters/src/xpath-queries.ts). XMark's are those XPath 3.1 can state without element constructors, with its joins cut to 200 people and its `order by` written with `fn:sort`. The general set uses wildcard namespaces, so that it fits any vocabulary, and asks for names, attributes, text, positions and ancestors.",
    "**Checked results.** The number of items the queries return must equal exemplar's. A walk returns its nodes and the test counts them, so that every library visits each node rather than counting a path without walking it.",
    "**Memory** is measured as for [trees](trees.md#how-these-tests-work). Saxon-HE's is the Java heap its trees hold, measured the same way inside its JVM.",
    '**Compiling.** None of the libraries documents a call that only compiles, so each compiled expression runs once, over a document of one element, which costs next to nothing. Only XMark and the OpenStack manuals run this test, as only the query set matters. Saxon-HE runs with its cache of compiled expressions off.',
  ],
};

/** What the charts of the tests that transform show. */
const TRANSFORM_SUBTITLE =
  'MB of documents transformed per second, on the documents each library read correctly. Higher is better.';

const XSLT: FeaturePage = {
  file: 'xslt.md',
  title: 'XSLT',
  summary: 'transforming documents with real XSLT 3.0 stylesheets, and compiling them.',
  intro:
    'This page compares XSLT 3.0 processors running real stylesheets over real documents. exemplar is timed through both its sync and its async API. Saxon-HE runs in Java and is shown as a reference.',
  libraries: {
    exemplar: 'XSLT 3.0, by `compile` and `transform`',
    'exemplar-async': 'XSLT 3.0, by `compileAsync` and `transformAsync`',
    'saxon-js-2': 'XSLT 3.0 for JavaScript',
    'saxon-he': 'XSLT 3.0 in Java, timed in its own JVM',
  },
  tests: [
    {
      workload: 'xslt-html',
      title: 'Transforming to HTML',
      shortTitle: 'XSLT to HTML',
      about:
        "Each library runs the dataset's stylesheet over every document and serializes the result to a string by the HTML method.",
      subtitle: TRANSFORM_SUBTITLE,
    },
    {
      workload: 'xslt-xml',
      title: 'Transforming to XML',
      shortTitle: 'XSLT to XML',
      about: 'The same transforms, with the result serialized by the XML method.',
      subtitle: TRANSFORM_SUBTITLE,
    },
    {
      workload: 'xslt-compile',
      unit: 'compile-rate',
      title: 'Compiling stylesheets',
      shortTitle: 'Compiling XSLT',
      about:
        "Each library compiles the dataset's stylesheet 10 times and runs each compiled stylesheet over a one-element document.",
      subtitle: 'Stylesheets compiled and run per second. Higher is better.',
    },
  ],
  before: stylesheetsTable,
  method: [
    "**Prepared first.** Each library parses every document into its own tree and compiles the stylesheet before timing. The test then transforms each document and serializes the result to a string, unindented. Each library is given the output method through its API, in place of the stylesheet's `xsl:output`.",
    '**Saxon-JS** compiles stylesheets only with its command-line compiler, which writes them as SEF files, or through `fn:transform`. The transforms run the SEF file its compiler wrote before timing; the compiling test goes through `fn:transform` with the stylesheet as text, which Saxon-JS does not cache.',
    '**exemplar** compiles with a new compiler each time in the compiling test, as a program compiling a stylesheet would.',
    '**Results are not compared** between libraries: processors may serialize the same result in different ways where XSLT leaves it open, and `generate-id()` gives different ids.',
    '**Compiling** runs from the first document of each dataset, as only the stylesheet matters.',
  ],
};

/** The pages for each kind of library, in the order the overview lists them. */
export const FEATURE_PAGES: readonly FeaturePage[] = [READING, TREES, XPATH, XSLT];

/** The pages that are not about one kind of library, by file. */
export const OVERVIEW_PAGE = 'README.md';
export const METHOD_PAGE = 'method.md';
