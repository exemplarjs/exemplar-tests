import { type TNode, parse as parseTxml } from 'txml/txml';
import type { Adapter } from './adapter.ts';
import { type CanonicalWriter, canonicalFromText } from './canonical.ts';
import { decode } from './decode.ts';
import { packageAdapter, treeTask } from './tasks.ts';

/** txml's options for XML: whitespace and entities kept as the document has them. */
const OPTIONS = { keepWhitespace: true, decodeEntities: true, keepComments: false } as const;

/** Writes txml's nodes: elements, text, and processing instructions as targets, which it keeps without their data. */
function writeNodes(nodes: readonly (TNode | string)[], writer: CanonicalWriter): void {
  for (const node of nodes) {
    if (typeof node === 'string') {
      // At the top level, txml keeps the DOCTYPE and whitespace as strings, which the writer leaves out.
      writer.text(node);
    } else if (node.tagName.startsWith('?')) {
      writer.processingInstruction(node.tagName.slice(1), '');
    } else {
      const attributes = Object.entries(node.attributes).map(([name, value]) => [name, value ?? ''] as const);
      writer.startElement(node.tagName, attributes);
      writeNodes(node.children, writer);
      writer.endElement(node.tagName);
    }
  }
}

/** Parses text to txml's nodes. */
function parse(text: string): (TNode | string)[] {
  return parseTxml(text, OPTIONS);
}

/** txml, a small tree parser, which reads no DTD and recovers from some errors. */
export const txmlAdapter: Adapter = packageAdapter(
  'txml',
  canonicalFromText((writer, text) => writeNodes(parse(text), writer)),
  {
    tree: treeTask(
      (input) => parse(decode(input.bytes)),
      (nodes) => nodes.length
    ),
  }
);
