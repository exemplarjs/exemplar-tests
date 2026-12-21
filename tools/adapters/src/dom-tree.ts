import { NodeType } from '@exemplarjs/dom';
import type { CanonicalWriter } from './canonical.ts';

/** A DOM list of nodes by index: an element's attributes, or a document type's notations. */
interface NodeMap {
  readonly length: number;
  item(index: number): DomNode | null;
}

/** The parts of a W3C DOM node the canonical form reads, as exemplar, @xmldom/xmldom and Saxon-JS give them. */
export interface DomNode {
  readonly nodeType: number;
  readonly nodeName: string;
  readonly nodeValue: string | null;
  readonly firstChild: DomNode | null;
  readonly nextSibling: DomNode | null;
  readonly attributes?: NodeMap | null;
  /** Documents. */
  readonly doctype?: DomNode | null;
  /** Document types. */
  readonly notations?: NodeMap | null;
  /** Notations. */
  readonly publicId?: string | null;
  readonly systemId?: string | null;
  /** Processing instructions, whose name Saxon-JS gives only here. */
  readonly target?: string;
}

/** The nodes a DOM list holds, none when it is absent. */
function nodesOf(map: NodeMap | null | undefined): DomNode[] {
  return Array.from({ length: map?.length ?? 0 }, (_, i) => map?.item(i) as DomNode);
}

/** Writes a DOM tree's canonical form: its notations, then its elements, text and processing instructions. */
export function writeDomTree(document: DomNode, writer: CanonicalWriter): void {
  for (const { nodeName, publicId, systemId } of nodesOf(document.doctype?.notations))
    writer.notation(nodeName, publicId, systemId);
  writeChildren(document, writer);
}

function writeChildren(node: DomNode, writer: CanonicalWriter): void {
  for (let child = node.firstChild; child !== null; child = child.nextSibling) writeNode(child, writer);
}

/** Writes one node and what lies below it. */
function writeNode(node: DomNode, writer: CanonicalWriter): void {
  const { nodeType, nodeName, nodeValue } = node;
  const value = nodeValue ?? '';
  if (nodeType === NodeType.ELEMENT_NODE) {
    const attributes = nodesOf(node.attributes).map(
      (attribute) => [attribute.nodeName, attribute.nodeValue ?? ''] as const
    );
    writer.startElement(nodeName, attributes);
    writeChildren(node, writer);
    writer.endElement(nodeName);
  } else if (nodeType === NodeType.TEXT_NODE) writer.text(value);
  else if (nodeType === NodeType.CDATA_SECTION_NODE) writer.cdata(value);
  else if (nodeType === NodeType.ENTITY_REFERENCE_NODE) writeChildren(node, writer);
  else if (nodeType === NodeType.PROCESSING_INSTRUCTION_NODE)
    writer.processingInstruction(node.target ?? nodeName, value);
}
