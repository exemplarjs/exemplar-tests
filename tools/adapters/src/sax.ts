import sax, { type SAXParser } from 'sax';
import type { Adapter } from './adapter.ts';
import { canonicalFromText } from './canonical.ts';
import { type Counter, attributeLength, attributePairs, instructionLength, attributeValue } from './content.ts';
import { packageAdapter, pushTasks } from './tasks.ts';

/** Throws sax's error, so that any error event rejects the document. */
function fail(error: Error): never {
  throw error;
}

/** sax's options for the timed workloads: namespace-aware, with its table of HTML entities kept out of XML. */
const NAMESPACE_AWARE_OPTIONS = { xmlns: true, strictEntities: true } as const;

/** A strict parser whose error events throw, with sax's options; set its handlers by name to keep it fast. */
function strictParser(options: Readonly<Record<string, boolean>> = NAMESPACE_AWARE_OPTIONS): SAXParser {
  const parser = sax.parser(true, options);
  // oxlint-disable-next-line unicorn/prefer-add-event-listener -- sax's parser takes handlers only as properties
  parser.onerror = fail;
  return parser;
}

/** Creates a strict parser whose handlers count the content `content.ts` defines. */
function createCounter(): Counter<SAXParser> {
  let total = 0;
  let depth = 0;
  const countText = (value: string): void => {
    if (depth > 0) total += value.length;
  };
  const parser = strictParser();
  parser.onopentag = (tag) => {
    depth++;
    total += tag.local.length;
    const { attributes } = tag;
    for (const name in attributes) total += attributeLength(name, attributeValue(attributes[name] ?? ''));
  };
  parser.onclosetag = () => {
    depth--;
  };
  // oxlint-disable-next-line unicorn/prefer-add-event-listener -- sax's parser takes handlers only as properties
  parser.ontext = countText;
  parser.oncdata = countText;
  parser.onprocessinginstruction = (instruction) => {
    total += instructionLength(instruction.name, instruction.body);
  };
  return { parser, total: () => total };
}

/** sax, the most widely used push parser, in strict mode, namespace-aware unless told otherwise; any error event rejects a document. */
export const saxAdapter: Adapter = packageAdapter(
  'sax',
  canonicalFromText((writer, text, { namespaceAware = true }) => {
    // Strict entities keep sax's table of HTML entities out of XML documents.
    const parser = strictParser({ xmlns: namespaceAware, strictEntities: true });
    parser.onopentag = (tag) => writer.startElement(tag.name, attributePairs(tag.attributes));
    parser.onclosetag = (name) => writer.endElement(name);
    // oxlint-disable-next-line unicorn/prefer-add-event-listener -- sax's parser takes handlers only as properties
    parser.ontext = (data) => writer.text(data);
    parser.oncdata = (data) => writer.cdata(data);
    parser.onprocessinginstruction = ({ name, body }) => writer.processingInstruction(name, body);
    parser.write(text).close();
  }),
  pushTasks(
    createCounter,
    (parser, text) => parser.write(text).close(),
    (parser) => parser.close()
  )
);
