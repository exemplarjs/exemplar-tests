import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import type * as Libxmljs4 from 'libxmljs4';
import type { Adapter } from './adapter.ts';
import { type CanonicalWriter, canonicalBy } from './canonical.ts';
import { attributeLength, instructionLength } from './content.ts';
import { packageAdapter, treeTask } from './tasks.ts';

/** libxml2's options for reading as the other libraries do: entities replaced, DTD defaults applied, no network, no size limits. */
const OPTIONS = { noent: true, dtdattr: true, nonet: true, huge: true } as const;

/** libxml2's error domain for namespace errors, and the level of an error as against a warning. */
const NAMESPACE_DOMAIN = 3;
const ERROR_LEVEL = 2;

let bindings: typeof Libxmljs4 | undefined;

/** Loads the native bindings on first use, so that importing the adapters loads no native code. */
function loadLibxmljs4(): typeof Libxmljs4 {
  bindings ??= createRequire(import.meta.url)('libxmljs4') as typeof Libxmljs4;
  return bindings;
}

/** Parses bytes, which libxml2 decodes by the document's own encoding, with `OPTIONS` unless given others. */
function parse(bytes: Uint8Array, options: Libxmljs4.ParserOptions = OPTIONS): Libxmljs4.ParsedDocument {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return loadLibxmljs4().parseXml(buffer, options);
}

/** The options that also read the DTD and entities a document refers to, given its location. */
function dtdLoadOptions(systemId: string): Libxmljs4.ParserOptions {
  return { ...OPTIONS, dtdload: true, baseUrl: systemId };
}

/** An element's qualified name, from its local name and its namespace's prefix. */
function qualifiedName(name: string, prefix: string | null | undefined): string {
  return prefix ? `${prefix}:${name}` : name;
}

/** Writes an element: its namespace declarations as attributes, as the other trees report them, then its attributes. */
function writeElement(element: Libxmljs4.Element, writer: CanonicalWriter): void {
  const attributes: [string, string][] = element
    .namespaces(true)
    .map((namespace) => [namespace.prefix() ? `xmlns:${namespace.prefix()}` : 'xmlns', namespace.href()]);
  for (const attribute of element.attrs())
    attributes.push([qualifiedName(attribute.name(), attribute.namespace()?.prefix()), attribute.value()]);
  const name = qualifiedName(element.name(), element.namespace()?.prefix());
  writer.startElement(name, attributes);
  for (const child of element.childNodes()) writeNode(child, writer);
  writer.endElement(name);
}

/** Writes a node of the document: an element, text, CDATA, or a processing instruction, those in the DTD included. */
function writeNode(node: Libxmljs4.Node, writer: CanonicalWriter): void {
  const type = node.type() as string;
  const element = node as Libxmljs4.Element;
  if (type === 'dtd') for (const child of element.childNodes()) writeNode(child, writer);
  else if (type === 'element') writeElement(element, writer);
  else if (type === 'text') writer.text(element.text());
  else if (type === 'cdata') writer.cdata(element.text());
  else if (type === 'pi') writer.processingInstruction(element.name(), element.text());
}

/** The document's own children, which are the root's siblings: processing instructions, comments and the DTD. */
function* documentChildren(document: Libxmljs4.Document): Generator<Libxmljs4.Node> {
  let node: Libxmljs4.Node | null = document.root();
  while (node?.prevSibling() != null) node = node.prevSibling();
  for (; node !== null; node = node.nextSibling()) yield node;
}

/** Counts the content `content.ts` defines in a node and below it. */
function countNode(node: Libxmljs4.Node): number {
  const type = node.type() as string;
  const element = node as Libxmljs4.Element;
  if (type === 'text' || type === 'cdata') return element.text().length;
  if (type === 'pi') return instructionLength(element.name(), element.text());
  if (type !== 'element') return 0;
  let total = element.name().length;
  for (const attribute of element.attrs()) total += attributeLength(attribute.name(), attribute.value());
  for (const child of element.childNodes()) total += countNode(child);
  return total;
}

/** libxmljs4: libxml2's tree, through native bindings, on Node only. */
export const libxmljs4Adapter: Adapter = packageAdapter(
  'libxmljs4',
  // Any configuration but `standalone` reads the document's DTD and entities, and `validating` validates.
  canonicalBy((writer, { bytes, systemId }, { namespaceAware }, configuration) => {
    const baseOptions = configuration === 'standalone' ? OPTIONS : dtdLoadOptions(systemId);
    const document = parse(bytes, { ...baseOptions, ...(configuration === 'validating' && { dtdvalid: true }) });
    // libxml2 keeps a document that breaks Namespaces, reporting it as an error, which makes it not namespace-well-formed.
    const errors = document.errors.filter((error) => error.level >= ERROR_LEVEL);
    const namespaceError = errors.find((error) => error.domain === NAMESPACE_DOMAIN);
    if (namespaceError !== undefined && namespaceAware !== false) throw namespaceError;
    for (const node of documentChildren(document)) writeNode(node, writer);
    // Any other error in a document it keeps breaks a validity constraint.
    return errors.filter((error) => error.domain !== NAMESPACE_DOMAIN).length;
  }),
  {
    tree: treeTask(
      (input) => parse(input.bytes),
      (document) => (document.root() === null ? 0 : 1)
    ),
    dtd: {
      run(input) {
        const document = parse(input.bytes, dtdLoadOptions(pathToFileURL(input.path).href));
        return [...documentChildren(document)].reduce((sum, node) => sum + countNode(node), 0);
      },
    },
  },
  { nativeMemory: () => loadLibxmljs4().memoryUsage() }
);
