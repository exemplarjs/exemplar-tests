import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { StringSink, XMLOutputFactory } from '@exemplarjs/writer';
import {
  type AsyncStreamReader,
  EventType,
  type StreamReader,
  type XMLEvent,
  type XMLInputFactory,
} from '@exemplarjs/xml';
import type { Adapter } from './adapter.ts';
import { type Tally, instructionLength } from './content.ts';
import { type ExemplarBuild, LINKED_BUILD, loadBuild, fileAccessOptions } from './exemplar-build.ts';
import { canonicalOfExemplar } from './exemplar-canonical.ts';
import { createExemplarXPathAdapter } from './exemplar-xpath.ts';
import { exemplarXsltTasks } from './exemplar-xslt.ts';
import { fileStream } from './file-stream.ts';
import { type Task, type Tasks, adapterOf, treeTask } from './tasks.ts';
import { xpathTasks } from './xpath-workload.ts';

/** Adds one event of a cursor, sync or async, to a tally. */
function countEvent(event: number, reader: StreamReader | AsyncStreamReader, tally: Tally): void {
  if (event === EventType.START_ELEMENT) {
    tally.depth++;
    tally.total += reader.localName().length;
    for (let i = 0; i < reader.attributeCount(); i++)
      tally.total += reader.attributeLocalName(i).length + reader.attributeValue(i).length;
  } else if (event === EventType.END_ELEMENT) {
    tally.depth--;
  } else if (event === EventType.CHARACTERS || event === EventType.CDATA || event === EventType.SPACE) {
    if (tally.depth > 0) tally.total += reader.text().length;
  } else if (event === EventType.PROCESSING_INSTRUCTION) {
    tally.total += instructionLength(reader.piTarget(), reader.piData());
  }
}

/** Counts the content `content.ts` defines. */
function count(reader: StreamReader): number {
  const tally = { total: 0, depth: 0 };
  for (let event = reader.next(); event !== EventType.END_DOCUMENT; event = reader.next())
    countEvent(event, reader, tally);
  return tally.total;
}

/** Counts a file's content as it streams, through the async reader as exemplar's guide reads files. */
async function countFile(factory: XMLInputFactory, file: string): Promise<number> {
  const tally = { total: 0, depth: 0 };
  await factory
    .createAsyncStreamReader(fileStream(file))
    .forEachEvent((event, reader) => countEvent(event, reader, tally));
  return tally.total;
}

/** Writes events with the event writer to a string; returns its length. */
function writeEvents(events: readonly XMLEvent[], factory: XMLOutputFactory, sink: StringSink): number {
  const writer = factory.createEventWriter(sink);
  for (const event of events) writer.add(event);
  writer.flush();
  return sink.toString().length;
}

/** The `dtd` workload: documents read with the DTDs and entities below their folder, by one factory for each folder. */
function dtdTask({ xml, inputOptions }: ExemplarBuild, { fileResolver }: NonNullable<ExemplarBuild['files']>): Task {
  const factories = new Map<string, XMLInputFactory>();
  const createFactory = (root: string): XMLInputFactory =>
    new xml.XMLInputFactory({ ...inputOptions, ...fileAccessOptions(fileResolver({ root })) });
  return {
    run(input) {
      const source = { bytes: input.bytes, systemId: pathToFileURL(input.path).href };
      const factory = factories.getOrInsertComputed(path.dirname(input.path), createFactory);
      return count(factory.createStreamReader(source));
    },
  };
}

/** The workloads a build of exemplar performs, with factories, builders and compilers made anew. */
function exemplarTasks(build: ExemplarBuild): Tasks {
  const { xml, dom, writer, files, xdm, xpath } = build;
  const factory = new xml.XMLInputFactory(build.inputOptions);
  const domBuilder = new dom.DocumentBuilder(factory);
  const outputFactory = new writer.XMLOutputFactory();
  const xdmBuilder = xdm && new xdm.XdmDocumentBuilder(factory);
  const read: Task = { run: (input) => count(factory.createStreamReader(input.bytes)) };
  return {
    read,
    small: read,
    stream: { run: (input) => countFile(factory, input.path) },
    tree: treeTask(
      (input) => domBuilder.parse(input.bytes),
      (document) => (document.documentElement === null ? 0 : 1)
    ),
    write: {
      prepare: (input) => [...factory.createEventReader(input.bytes)],
      run: (_input, events) => writeEvents(events as readonly XMLEvent[], outputFactory, new writer.StringSink()),
    },
    ...(files && { dtd: dtdTask(build, files) }),
    ...(xdmBuilder && {
      xdm: treeTask(
        (input) => xdmBuilder.parse(input.bytes),
        (document) => document.tree.size
      ),
    }),
    // Queries run over the trees the `xdm` workload builds, so both read the same documents.
    ...(xdmBuilder && xpath && xpathTasks(createExemplarXPathAdapter(xpath.XPathCompiler, xdmBuilder))),
    ...exemplarXsltTasks(build, 'sync'),
  };
}

/** exemplar through its cursor, with XPath and XSLT through its own processors, from this workspace's build unless given another. */
export function createExemplarAdapter(build = LINKED_BUILD, name = 'exemplar'): Adapter {
  return adapterOf({ name, version: build.version, parse: canonicalOfExemplar }, exemplarTasks(build));
}

/** exemplar, as the conformance runs and the output check read it. */
export const exemplarAdapter: Adapter = createExemplarAdapter();

/** exemplar's XSLT processor by its asynchronous methods, `compileAsync` and `transformAsync`; it reads documents as exemplar does. */
export function createExemplarAsyncAdapter(): Adapter {
  const { version } = LINKED_BUILD;
  return adapterOf(
    { name: 'exemplar-async', version, parse: canonicalOfExemplar, parsesAs: 'exemplar' },
    exemplarXsltTasks(LINKED_BUILD, 'async')
  );
}

/** exemplar as another built checkout has it, such as `main`'s, timed beside this one; its output is checked as this build's. */
export async function loadExemplarAdapterFactory(
  checkout: string,
  name: string,
  version: string
): Promise<() => Adapter> {
  const build = await loadBuild(checkout, version);
  return () => createExemplarAdapter(build, name);
}
