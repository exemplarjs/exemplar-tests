import { LIMITS } from '@exemplarjs/test-common';
import { EventType, XMLInputFactory } from '@exemplarjs/xml';
import { byCodeUnit, isAllWhitespace, isCharacterData } from '@exemplarjs/xml/internal';

/** The element an XML fragment is wrapped in so that it parses as a document. */
const WRAPPER = 'qt3-fragment';

const factory = new XMLInputFactory({ coalescing: true, limits: LIMITS });

/** How two XML fragments are compared. */
export interface ComparisonOptions {
  /** Elements and attributes are compared by namespace and local name alone. */
  readonly ignorePrefixes?: boolean;
  /** Whitespace between an element's child elements does not count. */
  readonly ignoreLayout?: boolean;
  /** The XML version both are read as, 1.0 by default. */
  readonly version?: '1.0' | '1.1';
}

/** What reads a fragment. */
type Reader = ReturnType<typeof factory.createStreamReader>;

/** The element a reader is at the start of, as the comparison writes it: its name, then its attributes sorted, each name with its namespace. */
function startTag(reader: Reader, ignorePrefixes = false): string {
  const attributes: string[] = [];
  for (let i = 0; i < reader.attributeCount(); i++) {
    const name = ignorePrefixes ? reader.attributeLocalName(i) : reader.attributeName(i);
    attributes.push(`{${reader.attributeNamespace(i)}}${name}=${JSON.stringify(reader.attributeValue(i))}`);
  }
  const name = ignorePrefixes ? reader.localName() : reader.name();
  return `<{${reader.namespaceURI()}}${name} ${attributes.toSorted(byCodeUnit).join(' ')}>`;
}

/** What a reader is at, as the comparison writes it: an element up to its end tag, or an event; nothing for one that is not compared. */
function comparableNode(reader: Reader, type: EventType, options: ComparisonOptions): string {
  if (isCharacterData(type)) return `"${JSON.stringify(reader.text())}"`;
  if (type === EventType.START_ELEMENT)
    return `${startTag(reader, options.ignorePrefixes)}${contentOf(reader, options)}</>`;
  if (type === EventType.COMMENT) return `<!--${JSON.stringify(reader.text())}-->`;
  return type === EventType.PROCESSING_INSTRUCTION ? `<?${reader.piTarget()} ${JSON.stringify(reader.piData())}?>` : '';
}

/** What the element a reader is at the start of holds, up to its end tag. */
function contentOf(reader: Reader, options: ComparisonOptions): string {
  const children: { readonly comparable: string; readonly isBlank: boolean }[] = [];
  let hasElements = false;
  for (let type = reader.next(); type !== EventType.END_ELEMENT; type = reader.next()) {
    hasElements ||= type === EventType.START_ELEMENT;
    const isBlank = isCharacterData(type) && isAllWhitespace(reader.text());
    children.push({ comparable: comparableNode(reader, type, options), isBlank });
  }
  // Whitespace between child elements lays them out.
  const ignoresWhitespace = options.ignoreLayout === true && hasElements;
  return children.map(({ comparable, isBlank }) => (ignoresWhitespace && isBlank ? '' : comparable)).join('');
}

/**
 * An XML fragment in a form two equal fragments share: attributes sorted, namespace declarations
 * left out, adjacent text joined; undefined when it is not well-formed.
 */
function comparableXml(fragment: string, options: ComparisonOptions): string | undefined {
  const { version = '1.0' } = options;
  try {
    const reader = factory.createStreamReader(`<?xml version="${version}"?><${WRAPPER}>${fragment}</${WRAPPER}>`);
    reader.next();
    const content = contentOf(reader, options);
    reader.next();
    return content;
  } catch {
    return undefined;
  }
}

/** Whether two XML fragments are equal as `assert-xml` compares them. */
export function xmlEqual(actual: string, expected: string, options: ComparisonOptions = {}): boolean {
  const comparable = comparableXml(actual, options);
  return comparable !== undefined && comparable === comparableXml(expected, options);
}
