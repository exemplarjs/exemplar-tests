import { type AnyXmlEvent, EventReaderSync, StreamReader, StreamReaderSync, WriterSync, XmlEventType } from 'stax-xml';
import type { Adapter } from './adapter.ts';
import { type CanonicalWriter, canonicalBy } from './canonical.ts';
import { type Tally, attributeLength, instructionLength, localLength } from './content.ts';
import { detectedEncoding } from './decode.ts';
import { encodedFileStream } from './file-stream.ts';
import { type Task, packageAdapter } from './tasks.ts';

/** A cursor, sync or async. */
type Cursor = StreamReaderSync | StreamReader;

/** Writes the current event to the canonical writer. */
function writeEvent(reader: Cursor, writer: CanonicalWriter): void {
  const type = reader.eventType();
  const [name, text] = [reader.name() ?? '', reader.text() ?? ''];
  if (type === XmlEventType.START_ELEMENT) {
    const attributes: [string, string][] = [];
    for (let i = 0; i < reader.attributeCount(); i++)
      attributes.push([reader.attributeName(i) ?? '', reader.attributeValue(i) ?? '']);
    writer.startElement(name, attributes);
  } else if (type === XmlEventType.END_ELEMENT) writer.endElement(name);
  else if (type === XmlEventType.CHARACTERS) writer.text(text);
  else if (type === XmlEventType.CDATA) writer.cdata(text);
  else if (type === XmlEventType.PROCESSING_INSTRUCTION) writer.processingInstruction(name, text);
}

/** Adds the current event to a tally. */
function countEvent(reader: Cursor, tally: Tally): void {
  const type = reader.eventType();
  if (type === XmlEventType.START_ELEMENT) tally.depth++;
  else if (type === XmlEventType.END_ELEMENT) tally.depth--;
  switch (type) {
    case XmlEventType.START_ELEMENT: {
      tally.total += localLength(reader.name() ?? '');
      for (let i = 0; i < reader.attributeCount(); i++) {
        tally.total += attributeLength(reader.attributeName(i) ?? '', reader.attributeValue(i) ?? '');
      }
      break;
    }
    case XmlEventType.CHARACTERS:
    case XmlEventType.CDATA: {
      if (tally.depth > 0) tally.total += reader.text()?.length ?? 0;
      break;
    }
    case XmlEventType.PROCESSING_INSTRUCTION: {
      tally.total += instructionLength(reader.name() ?? '', reader.text() ?? '');
      break;
    }
    default:
  }
}

/** stax-xml's options: document mode, and the encoding a document is in, which it is told rather than finding, when not UTF-8. */
function documentOptions(encoding: string | undefined): { documentMode: 'document'; encoding?: string } {
  return { documentMode: 'document', ...(encoding !== undefined && { encoding }) };
}

/** Reads a document held in memory through the sync reader. */
const read: Task = {
  run({ bytes }) {
    const reader = new StreamReaderSync(bytes, documentOptions(detectedEncoding(bytes)));
    const tally = { total: 0, depth: 0 };
    while (reader.next() !== null) countEvent(reader, tally);
    return tally.total;
  },
};

/** stax-xml, the StAX-style pull parser, through its current-token readers. */
export const staxXmlAdapter: Adapter = packageAdapter(
  'stax-xml',
  canonicalBy((writer, { bytes }, { namespaceAware = true, useDeclaredEncoding = false }) => {
    const encoding = useDeclaredEncoding ? detectedEncoding(bytes) : undefined;
    const reader = new StreamReaderSync(bytes, { ...documentOptions(encoding), namespaceAware });
    while (reader.next() !== null) writeEvent(reader, writer);
  }),
  {
    read,
    small: read,
    stream: {
      async run(input) {
        const { chunks, encoding } = await encodedFileStream(input.path);
        const reader = new StreamReader(chunks, documentOptions(encoding));
        const tally = { total: 0, depth: 0 };
        // eslint-disable-next-line no-await-in-loop -- input arrives in order, each chunk before the next
        while ((await reader.next()) !== null) countEvent(reader, tally);
        return tally.total;
      },
    },
    write: {
      prepare: ({ bytes }) => [...new EventReaderSync(bytes, documentOptions(detectedEncoding(bytes)))],
      run(_input, events) {
        const writer = new WriterSync();
        for (const event of events as readonly AnyXmlEvent[]) writer.writeEvent(event);
        return writer.getXmlString().length;
      },
    },
  },
  { checkOptions: { useDeclaredEncoding: true } }
);
