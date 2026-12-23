import { messageOf } from '@exemplarjs/test-common';

/** A conformance configuration: which external content a parser reads, and whether it validates. */
export type Configuration = 'standalone' | 'external' | 'validating';

/** The XML Test Suite's canonical forms; the second adds notation declarations. */
export type CanonicalForm = 'first' | 'second';

/** The benchmark tasks every library performs the same way, in the order the reports list them. */
export const WORKLOADS = [
  'read',
  'tree',
  'xdm',
  'xpath',
  'axes',
  'compile',
  'xslt-html',
  'xslt-xml',
  'xslt-compile',
  'stream',
  'small',
  'write',
  'dtd',
] as const;

/** A benchmark task every library performs the same way. */
export type Workload = (typeof WORKLOADS)[number];

/** The workloads that run XPath queries, which XPath processors take part in. */
export const XPATH_WORKLOADS: ReadonlySet<Workload> = new Set(['xpath', 'axes', 'compile']);

/** The workloads that run a dataset's stylesheet, which only datasets with one run. */
export const XSLT_WORKLOADS: ReadonlySet<Workload> = new Set(['xslt-html', 'xslt-xml', 'xslt-compile']);

/** The workloads that build trees, whose memory is measured too. */
export const TREE_WORKLOADS: ReadonlySet<Workload> = new Set(['tree', 'xdm']);

/** A document to parse: its bytes and its location. */
export interface Source {
  readonly bytes: Uint8Array;
  /** The document's file URL. */
  readonly systemId: string;
}

/** A document the library rejected, with as much of the error as it reports. */
export interface Rejection {
  readonly accepted: false;
  readonly message: string;
  readonly code?: string;
  readonly line?: number;
  readonly column?: number;
  readonly systemId?: string;
}

/** A document the library accepted, in canonical form. */
export interface Acceptance {
  readonly accepted: true;
  readonly canonical: string;
  readonly validityErrors: number;
  /** The codes of the validity errors, for adapters that report them. */
  readonly validityCodes?: readonly string[];
}

/** What a library made of one document. */
export type Outcome = Acceptance | Rejection;

/** Per-document settings beyond the configuration. */
export interface ParseOptions {
  /** False for documents that use colons in ways Namespaces forbids. */
  readonly namespaceAware?: boolean;
  /** Feeds the bytes in chunks of this size, for adapters that read chunks. */
  readonly chunkSize?: number;
  /** Decodes the bytes to a string first, for adapters that read strings as well as bytes. */
  readonly asText?: boolean;
  /** For stax-xml: tells it the encoding the document declares, as the timed workloads do. */
  readonly useDeclaredEncoding?: boolean;
  /** The directory external entities and DTDs may be read from, under the configurations that read them. */
  readonly root?: string;
  /** For exemplar: the reading API to parse with; the cursor by default. */
  readonly api?: ExemplarApi;
  /** For exemplar's SAX: false leaves out processing instructions in the DTD, which a DOM has no place for. */
  readonly dtdProcessingInstructions?: boolean;
}

/** exemplar's reading APIs: the cursor, event objects, SAX and the DOM, each sync or async; or a copy through the writer, read again. */
export type ExemplarApi =
  | 'cursor'
  | 'async-cursor'
  | 'events'
  | 'async-events'
  | 'sax'
  | 'async-sax'
  | 'dom'
  | 'async-dom'
  | 'round-trip';

/** A document prepared for a timed workload. */
export interface Input {
  readonly path: string;
  /** The document's bytes, loaded before timing: what every library starts from, decoding them itself or through `decode`. */
  readonly bytes: Uint8Array;
  /** For the XSLT workloads: the absolute path of the dataset's stylesheet. */
  readonly stylesheet?: string;
  /** The folder the stylesheet and the modules it imports are read from; the stylesheet's own folder when not given. */
  readonly stylesheetRoot?: string;
  /** The OASIS catalog the stylesheet's modules and the documents it loads are resolved through, before files. */
  readonly catalog?: string;
  /** The folder of the document's dataset, below which the documents it refers to are read too. */
  readonly documentRoot?: string;
}

/** An XML parser as the conformance runner and the benchmarks' output check read it: a verdict and a canonical form. */
export interface XmlParser {
  readonly name: string;
  readonly version: string;
  /** Parses a document and returns its canonical form, or why it was rejected. */
  parse(
    source: Source,
    configuration: Configuration,
    form: CanonicalForm,
    options?: ParseOptions
  ): Outcome | Promise<Outcome>;
}

/**
 * An XML library the benchmarks time: a parser with the workloads it performs. `run` returns a count that
 * depends on everything the workload read or wrote, which the harness checks across libraries.
 */
export interface Adapter extends XmlParser {
  readonly workloads: readonly Workload[];
  /** Prepares an input before timing, for workloads such as `write` that start from the library's own form of the document; a promise is awaited before timing. */
  prepare?(workload: Workload, input: Input): unknown;
  /** Performs one workload and returns a count that depends on everything it read or wrote. */
  run(workload: Workload, input: Input, prepared?: unknown): number | Promise<number>;
  /** Builds and returns the library's tree for a tree workload, which keeps it to measure the memory it retains. */
  build?(input: Input, workload: Workload): unknown;
  /** The memory the library holds outside V8, which the tree workloads count as retained too. */
  nativeMemory?(): number;
  /** The library whose parser this one reads with, whose checked output stands for its own. */
  readonly parsesAs?: string;
  /** Options the benchmarks' output check reads with, where the timed settings write the same content in another form. */
  readonly checkOptions?: ParseOptions;
  /** Times a workload over every input in a process of its own, after `warmups` untimed passes, for a library outside Node. */
  timeAll?(workload: Workload, inputs: readonly Input[], warmups: number): Promise<PassTimes>;
}

/** One timed pass over every input, in order: each input's milliseconds, 1 where it threw, and its count. */
export interface PassTimes {
  readonly ms: readonly number[];
  readonly failed: readonly number[];
  readonly counts: readonly number[];
  /** The heap the process had in use after the pass. */
  readonly heapUsed: number;
  /** For `axes`: the pass's milliseconds for each query, summed over the documents. */
  readonly queryMs?: readonly number[];
  /** For `xdm`: the memory every document's tree holds, all kept at once. */
  readonly retained?: number;
  /** For a pass timed in the worker's own process: the time from its start to its end, and the most memory the process has used. */
  readonly totalMs?: number;
  readonly maxRss?: number;
}

/** The size of the chunks the `stream` workload reads a file in. */
export const FILE_CHUNK_BYTES = 65_536;

/** The longest message a rejection keeps of what a library says. */
const MESSAGE_LENGTH = 500;

/** Turns anything a library throws into a rejection. */
export function rejection(error: unknown): Rejection {
  return { accepted: false, message: messageOf(error).slice(0, MESSAGE_LENGTH) };
}

/** Builds the error an adapter throws for a workload its library has no style for. */
export function unsupported(adapter: string, workload: Workload): Error {
  return new Error(`${adapter} has no style for the ${workload} workload`);
}
