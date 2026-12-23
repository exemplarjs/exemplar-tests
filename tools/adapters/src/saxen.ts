import { Parser } from 'saxen';
import { XML_NAMESPACE } from '@exemplarjs/xml';
import type { Adapter } from './adapter.ts';
import { canonicalFromText } from './canonical.ts';
import { type Counter, attributeLength, instructionLength, localLength, splitInstruction } from './content.ts';
import { packageAdapter, pushTasks } from './tasks.ts';

/** The length of `<?` and of `?>`. */
const DELIMITER_LENGTH = 2;

/** Splits saxen's raw `<?target data?>` into its target and data. */
function instruction(raw: string): [string, string] | undefined {
  if (!raw.startsWith('<?') || !raw.endsWith('?>') || raw.length <= '<??>'.length) return undefined;
  const [target, data] = splitInstruction(raw.slice(DELIMITER_LENGTH, -DELIMITER_LENGTH));
  return target === '' ? undefined : [target, data];
}

/** A parser whose errors throw; namespace-aware, with the `xml` prefix bound as the Namespaces specification binds it, unless told otherwise. */
function strictParser(namespaceAware = true): Parser {
  const parser = new Parser();
  if (namespaceAware) parser.ns({ [XML_NAMESPACE]: 'xml' });
  parser.on('error', (error) => {
    throw error;
  });
  return parser;
}

/** Creates a parser whose handlers count the content `content.ts` defines. */
function createCounter(): Counter<Parser> {
  let total = 0;
  let depth = 0;
  const parser = strictParser();
  parser.on('openTag', (name, attributes, decodeEntities, selfClosing) => {
    if (!selfClosing) depth++;
    total += localLength(name);
    const values = attributes();
    for (const key in values) total += attributeLength(key, decodeEntities(values[key] ?? ''));
  });
  parser.on('closeTag', (_name, _decode, selfClosing) => {
    if (!selfClosing) depth--;
  });
  parser.on('text', (text, decodeEntities) => {
    if (depth > 0) total += decodeEntities(text).length;
  });
  parser.on('cdata', (text) => {
    if (depth > 0) total += text.length;
  });
  parser.on('question', (raw) => {
    const pi = instruction(raw);
    if (pi) total += instructionLength(...pi);
  });
  return { parser, total: () => total };
}

/** saxen, the fastest of the push parsers analysed, its entities decoded as its README asks of callers. */
export const saxenAdapter: Adapter = packageAdapter(
  'saxen',
  canonicalFromText((writer, text, { namespaceAware }) => {
    const parser = strictParser(namespaceAware);
    parser.on('openTag', (name, attributes, decodeEntities) =>
      writer.startElement(
        name,
        Object.entries(attributes()).map(([key, value]) => [key, decodeEntities(value)] as const)
      )
    );
    parser.on('closeTag', (name) => writer.endElement(name));
    parser.on('text', (data, decodeEntities) => writer.text(decodeEntities(data)));
    parser.on('cdata', (data) => writer.cdata(data));
    parser.on('question', (raw) => {
      const pi = instruction(raw);
      if (pi) writer.processingInstruction(...pi);
    });
    parser.parse(text);
  }),
  pushTasks(
    createCounter,
    (parser, text) => parser.parse(text),
    (parser) => parser.end()
  ),
  // Namespace mode renames prefixes, such as a default namespace's to `ns0`, which the canonical form would count as wrong.
  { checkOptions: { namespaceAware: false } }
);
