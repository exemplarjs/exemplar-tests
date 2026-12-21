import { readFileSync } from 'node:fs';
import { EventType, type StreamReader, XMLInputFactory } from '@exemplarjs/xml';
import { isCharacterData } from '@exemplarjs/xml/internal';

/** An element of a catalog file, read whole: its local name, attributes, child elements and text. */
export interface XmlElement {
  readonly name: string;
  /** Attributes by qualified name, as the catalog writes them. */
  readonly attributes: ReadonlyMap<string, string>;
  /** The namespaces the element declares, by prefix, and those it inherits where a suite's catalog is read. */
  readonly namespaces: ReadonlyMap<string, string>;
  readonly children: readonly XmlElement[];
  /** The element's own text, without its children's. */
  readonly text: string;
}

/** An element with nothing in it, for one a catalog leaves out. */
export const EMPTY_ELEMENT: XmlElement = {
  name: 'missing',
  attributes: new Map(),
  namespaces: new Map(),
  children: [],
  text: '',
};

const factory = new XMLInputFactory();

/** Reads the element whose start tag a reader is at, up to its end tag. */
function readElement(reader: StreamReader): XmlElement {
  const attributes = new Map<string, string>();
  for (let i = 0; i < reader.attributeCount(); i++) attributes.set(reader.attributeName(i), reader.attributeValue(i));
  const namespaces = new Map<string, string>();
  for (let i = 0; i < reader.namespaceCount(); i++) namespaces.set(reader.namespacePrefix(i), reader.namespaceURI(i));
  const name = reader.localName();
  const children: XmlElement[] = [];
  let text = '';
  for (let type = reader.next(); type !== EventType.END_ELEMENT; type = reader.next()) {
    if (type === EventType.START_ELEMENT) children.push(readElement(reader));
    else if (isCharacterData(type)) text += reader.text();
  }
  return { name, attributes, namespaces, children, text };
}

/** Reads an XML file into a tree of elements; comments and processing instructions are left out. */
export function readXmlElement(file: string): XmlElement {
  const reader = factory.createStreamReader(readFileSync(file));
  let type = reader.next();
  while (type !== EventType.START_ELEMENT) type = reader.next();
  return readElement(reader);
}

/** An attribute's value, `''` when the element lacks it. */
export function attribute(element: XmlElement, name: string): string {
  return element.attributes.get(name) ?? '';
}

/** The first child element of a name, if any. */
export function childNamed(element: XmlElement, name: string): XmlElement | undefined {
  return element.children.find((child) => child.name === name);
}

/** Every child element of a name. */
export function childrenNamed(element: XmlElement, name: string): XmlElement[] {
  return element.children.filter((child) => child.name === name);
}
