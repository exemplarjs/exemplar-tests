import { SaxesParser } from 'saxes';
import type { Adapter } from './adapter.ts';
import { canonicalFromText } from './canonical.ts';
import { type Counter, attributeLength, attributePairs, instructionLength } from './content.ts';
import { packageAdapter, pushTasks } from './tasks.ts';

/** A parser whose errors throw, namespace-aware or not. */
function strictParser<Aware extends boolean>(xmlns: Aware): SaxesParser<{ xmlns: Aware; position: false }> {
  const parser = new SaxesParser({ xmlns, position: false });
  parser.on('error', (error) => {
    throw error;
  });
  return parser;
}

/** The timed workloads read namespace-aware. */
const NAMESPACE_AWARE = true;

/** Creates a parser whose handlers count the content `content.ts` defines. */
function createCounter(): Counter<SaxesParser<{ xmlns: true; position: false }>> {
  let total = 0;
  let depth = 0;
  const countText = (value: string): void => {
    if (depth > 0) total += value.length;
  };
  const parser = strictParser(NAMESPACE_AWARE);
  parser.on('opentag', (tag) => {
    depth++;
    total += tag.local.length;
    const { attributes } = tag;
    for (const name in attributes) total += attributeLength(name, attributes[name]?.value ?? '');
  });
  parser.on('closetag', () => {
    depth--;
  });
  parser.on('text', countText);
  parser.on('cdata', countText);
  parser.on('processinginstruction', ({ target, body }) => {
    total += instructionLength(target, body);
  });
  return { parser, total: () => total };
}

/** saxes, a strict SAX-style parser, which reads no DTD beyond the predefined entities. */
export const saxesAdapter: Adapter = packageAdapter(
  'saxes',
  canonicalFromText((writer, text, options) => {
    const parser = strictParser(options.namespaceAware !== false);
    parser.on('opentag', (tag) => writer.startElement(tag.name, attributePairs(tag.attributes)));
    parser.on('closetag', (tag) => writer.endElement(tag.name));
    parser.on('text', (data) => writer.text(data));
    parser.on('cdata', (data) => writer.cdata(data));
    parser.on('processinginstruction', ({ target, body }) => writer.processingInstruction(target, body));
    parser.write(text).close();
  }),
  pushTasks(
    createCounter,
    (parser, text) => parser.write(text).close(),
    (parser) => parser.close()
  )
);
