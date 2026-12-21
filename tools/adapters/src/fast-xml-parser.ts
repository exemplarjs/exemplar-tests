import { XMLParser } from 'fast-xml-parser';
import { LIMITS } from '@exemplarjs/test-common';
import type { Adapter } from './adapter.ts';
import { type CanonicalWriter, canonicalFromText } from './canonical.ts';
import { decode } from './decode.ts';
import { packageAdapter, treeTask } from './tasks.ts';

/** fast-xml-parser's options for XML data: attributes, order, CDATA and values kept as strings. */
const OPTIONS = {
  ignoreAttributes: false,
  attributeNamePrefix: '',
  preserveOrder: true,
  trimValues: false,
  parseTagValue: false,
  parseAttributeValue: false,
  cdataPropName: '#cdata',
  ignorePiTags: false,
  processEntities: true,
  maxNestedTags: LIMITS.elementDepth,
} as const;

/** One node of the ordered output: its name maps to its children, and `:@` holds its attributes. */
type OrderedNode = Record<string, unknown> & { readonly ':@'?: Readonly<Record<string, string>> };

/** Writes the ordered output: elements, text, CDATA, and processing instructions, which it keeps without their data. */
function writeNodes(nodes: readonly OrderedNode[], writer: CanonicalWriter): void {
  for (const node of nodes) {
    const name = Object.keys(node).find((key) => key !== ':@') ?? '';
    const children = (node[name] ?? []) as OrderedNode[];
    if (name === '#text') {
      writer.text(node[name] as string);
    } else if (name === '#cdata') {
      for (const child of children) writer.cdata((child['#text'] as string | undefined) ?? '');
    } else if (name.startsWith('?')) {
      writer.processingInstruction(name.slice(1), '');
    } else {
      writer.startElement(name, Object.entries(node[':@'] ?? {}));
      writeNodes(children, writer);
      writer.endElement(name);
    }
  }
}

/** fast-xml-parser, which builds plain objects, reads internal entities but no external DTD, and recovers from errors; each call makes a parser of its own. */
export function createFastXmlParserAdapter(): Adapter {
  // eslint-disable-next-line typescript/no-deprecated -- the one setting that decodes character references, with the parser's limits kept
  const parser = new XMLParser({ ...OPTIONS, htmlEntities: true });
  return packageAdapter(
    'fast-xml-parser',
    canonicalFromText((writer, text) =>
      // eslint-disable-next-line typescript/no-deprecated -- the parser's own syntax check, its strictest documented mode
      writeNodes(parser.parse(text, true) as OrderedNode[], writer)
    ),
    {
      tree: treeTask(
        (input) => parser.parse(decode(input.bytes)) as unknown[],
        (nodes) => nodes.length
      ),
    }
  );
}
