import { type CanonicalizeOptions, canonicalize, canonicalizeAsync } from '@exemplarjs/canonical';
import { type Document, DocumentBuilder } from '@exemplarjs/dom';
import { type Attributes, type Locator, SAXParser, type SAXHandler } from '@exemplarjs/sax';
import { StringSink, XMLOutputFactory } from '@exemplarjs/writer';
import {
  type Doctype,
  EventType,
  type Source as ExemplarSource,
  type XMLEvent,
  type XMLInputFactory,
} from '@exemplarjs/xml';
import { fileResolver } from '@exemplarjs/xml/resolvers/file';
import { type ExemplarApi, type ParseOptions, type Source, type XmlParser, rejection } from './adapter.ts';
import { CanonicalWriter } from './canonical.ts';
import { decode } from './decode.ts';
import { writeDomTree } from './dom-tree.ts';
import { fileAccessOptions } from './exemplar-build.ts';
import { outcomeOf } from './exemplar-outcome.ts';

/** Writes what the canonical form keeps of a DTD: its processing instructions and notations. */
function writeDoctype({ processingInstructions, notations }: Doctype, writer: CanonicalWriter): void {
  for (const { target, data } of processingInstructions) writer.processingInstruction(target, data);
  for (const { name, publicId, systemId } of notations) writer.notation(name, publicId, systemId);
}

/** Writes an event object to the canonical writer. */
function writeEvent(event: XMLEvent, writer: CanonicalWriter): void {
  switch (event.type) {
    case EventType.START_DOCUMENT: {
      writer.version(event.version);
      break;
    }
    case EventType.START_ELEMENT: {
      writer.startElement(
        event.name.toString(),
        event.attributes.map((attribute) => [attribute.name.toString(), attribute.value] as const)
      );
      break;
    }
    case EventType.END_ELEMENT: {
      writer.endElement(event.name.toString());
      break;
    }
    case EventType.CHARACTERS:
    case EventType.SPACE:
    case EventType.CDATA: {
      writer.text(event.text);
      break;
    }
    case EventType.PROCESSING_INSTRUCTION: {
      writer.processingInstruction(event.target, event.data);
      break;
    }
    case EventType.DTD: {
      writeDoctype(event.doctype, writer);
      break;
    }
    default:
  }
}

/** A SAX handler that writes the canonical form, with the DTD's processing instructions or without. */
function saxHandler(writer: CanonicalWriter, dtdProcessingInstructions = true): SAXHandler {
  let locator: Locator | undefined;
  let inDtd = false;
  return {
    startDTD: () => {
      inDtd = true;
    },
    endDTD: () => {
      inDtd = false;
    },
    setDocumentLocator: (documentLocator) => {
      locator = documentLocator;
    },
    startDocument: () => writer.version(locator?.xmlVersion),
    startElement: (_uri, _localName, qName, attributes: Attributes) => {
      const pairs = Array.from(
        { length: attributes.length },
        (_, i) => [attributes.qName(i), attributes.value(i)] as const
      );
      writer.startElement(qName, pairs);
    },
    endElement: (_uri, _localName, qName) => writer.endElement(qName),
    characters: (text) => writer.text(text),
    // Whitespace in element content is still text of the canonical form, as the other APIs give it.
    ignorableWhitespace: (text) => writer.text(text),
    processingInstruction: (target, data) => {
      if (dtdProcessingInstructions || !inDtd) writer.processingInstruction(target, data);
    },
    notationDecl: (name, publicId, systemId) => writer.notation(name, publicId, systemId),
  };
}

/** Splits bytes into chunks of the given size. */
function* chunksOf(bytes: Uint8Array, size: number): Generator<Uint8Array> {
  for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size);
}

/** The same chunks as an asynchronous stream, so that a reader takes its asynchronous path. */
async function* streamOf(bytes: Uint8Array, size: number): AsyncGenerator<Uint8Array> {
  yield* chunksOf(bytes, size);
}

/** What exemplar's APIs read a document from: the bytes whole or in chunks, and as a stream for the async ones; or the text they decode to, for both. */
function inputsFor(
  { bytes, systemId }: Source,
  { asText, chunkSize }: ParseOptions
): Pick<ReadContext, 'input' | 'asyncInput'> {
  if (asText) {
    const decoded = { text: decode(bytes), systemId };
    return { input: decoded, asyncInput: decoded };
  }
  const content = chunkSize === undefined ? { bytes } : { chunks: chunksOf(bytes, chunkSize) };
  const stream = streamOf(bytes, chunkSize ?? bytes.length);
  return { input: { systemId, ...content }, asyncInput: { systemId, stream } };
}

/** Writes a document's tree in canonical form. */
function writeDocument(document: Document, writer: CanonicalWriter): void {
  writer.version(document.xmlVersion);
  writeDomTree(document, writer);
}

/** Output factories for the round trip: checked, or unchecked for documents whose names Namespaces does not allow. */
const checkedOutputFactory = new XMLOutputFactory();
const uncheckedOutputFactory = new XMLOutputFactory({ checkWellFormedness: false });

/** A SAX parser over a factory that reports system ids as written, as the canonical form wants them. */
function saxParser(factory: XMLInputFactory): SAXParser {
  return new SAXParser(factory, { resolveDTDURIs: false });
}

/** A document to read, the factory to read it with, and how its canonical form is written. */
interface ReadContext {
  readonly factory: XMLInputFactory;
  readonly input: ExemplarSource;
  readonly asyncInput: ExemplarSource;
  readonly systemId: string;
  readonly options: ParseOptions;
  /** What `canonicalize` writes the form by, for the APIs read with it. */
  readonly canonicalizeOptions: CanonicalizeOptions;
  /** What the other APIs write the form to: this package's writer, so that it and `canonicalize` check each other. */
  readonly writer: CanonicalWriter;
}

/** How each API reads a document: it gives the canonical form `canonicalize` writes, or writes it to the context's writer. */
const READERS: Readonly<Record<ExemplarApi, (context: ReadContext) => string | void | Promise<string | void>>> = {
  cursor: ({ factory, input, canonicalizeOptions }) =>
    canonicalize(factory.createStreamReader(input), canonicalizeOptions),
  'async-cursor': ({ factory, asyncInput, canonicalizeOptions }) =>
    canonicalizeAsync(factory.createAsyncStreamReader(asyncInput), canonicalizeOptions),
  // The document is copied through the event writer, and what it wrote is read again.
  'round-trip': ({ factory, input, systemId, options, canonicalizeOptions }) => {
    const copy = new StringSink();
    const outputFactory = options.namespaceAware === false ? uncheckedOutputFactory : checkedOutputFactory;
    const eventWriter = outputFactory.createEventWriter(copy);
    eventWriter.add(factory.createEventReader(input));
    eventWriter.flush();
    return canonicalize(factory.createStreamReader({ text: copy.toString(), systemId }), canonicalizeOptions);
  },
  events({ factory, input, writer }) {
    for (const event of factory.createEventReader(input)) writeEvent(event, writer);
  },
  async 'async-events'({ factory, asyncInput, writer }) {
    for await (const event of factory.createAsyncEventReader(asyncInput)) writeEvent(event, writer);
  },
  sax: ({ factory, input, options, writer }) =>
    saxParser(factory).parse(input, saxHandler(writer, options.dtdProcessingInstructions)),
  'async-sax': ({ factory, asyncInput, writer }) => saxParser(factory).parseAsync(asyncInput, saxHandler(writer)),
  dom: ({ factory, input, writer }) => writeDocument(new DocumentBuilder(factory).parse(input), writer),
  'async-dom': async ({ factory, asyncInput, writer }) =>
    writeDocument(await new DocumentBuilder(factory).parseAsync(asyncInput), writer),
};

/** Parses a document with one of exemplar's APIs, the cursor by default, and writes its canonical form. */
export const canonicalOfExemplar: XmlParser['parse'] = (source, configuration, form, options = {}) => {
  const { api = 'cursor', namespaceAware = true, root } = options;
  const externalAccess = root === undefined ? undefined : fileAccessOptions(fileResolver({ root }));
  const writer = new CanonicalWriter(form);
  return outcomeOf(configuration, namespaceAware, externalAccess, async (factory) => {
    const canonical = await READERS[api]({
      ...inputsFor(source, options),
      factory,
      systemId: source.systemId,
      options,
      canonicalizeOptions: { method: form === 'first' ? 'suite-first' : 'suite-second' },
      writer,
    });
    return canonical ?? writer.toString();
  }).catch(rejection);
};
