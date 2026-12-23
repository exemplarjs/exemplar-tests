/** The rule every adapter's `read` and `stream` count by, so that each document's count can be checked against exemplar's. */

/** The length of a qualified name's local part. */
export function localLength(name: string): number {
  return name.length - name.indexOf(':') - 1;
}

/** Whether an attribute is a namespace declaration, which the count leaves out. */
function isNamespaceDeclaration(name: string): boolean {
  return name === 'xmlns' || name.startsWith('xmlns:');
}

/** What an attribute adds to the count: its local name and value, or nothing for a namespace declaration. */
export function attributeLength(name: string, value: string): number {
  return isNamespaceDeclaration(name) ? 0 : localLength(name) + value.length;
}

/** What a processing instruction adds: its target and data, or nothing for an XML declaration reported as one. */
export function instructionLength(target: string, data: string): number {
  return target === 'xml' ? 0 : target.length + data.length;
}

/** A processing instruction's target and data, from what stands between its delimiters, for a parser that gives it whole. */
export function splitInstruction(body: string): [target: string, data: string] {
  const end = body.search(/[\s?]|$/);
  return [body.slice(0, end), body.slice(end).trimStart()];
}

/** An attribute's value, from a parser that gives an object for it when it tracks namespaces, and a string when not. */
export function attributeValue(attribute: string | { readonly value: string }): string {
  return typeof attribute === 'string' ? attribute : attribute.value;
}

/** A tag's attributes as pairs of names and values, from the same parsers. */
export function attributePairs(
  attributes: Readonly<Record<string, Parameters<typeof attributeValue>[0]>>
): [string, string][] {
  return Object.entries(attributes).map(([name, attribute]) => [name, attributeValue(attribute)]);
}

/** A running count, with the element depth it needs: text counts only inside the root element. */
export interface Tally {
  total: number;
  depth: number;
}

/** A parser whose handlers count the content this module defines, and the count. */
export interface Counter<P> {
  readonly parser: P;
  readonly total: () => number;
}
