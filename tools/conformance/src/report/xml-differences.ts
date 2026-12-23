import { byCodeUnit } from '@exemplarjs/xml/internal';
import type { Output } from '../records.ts';
import { xmlEqual } from '../xml-compare.ts';

/** How much of each side a difference shows. */
const SHOWN_LENGTH = 160;

/** How much the two sides show before the place they part. */
const CONTEXT_LENGTH = 40;

/** The highest code point written as itself everywhere. */
const ASCII_LIMIT = 127;

/** How far into two texts they are the same. */
function commonPrefixLength(left: string, right: string): number {
  let at = 0;
  while (at < left.length && at < right.length && left[at] === right[at]) at++;
  return at;
}

/** What two texts have where they first differ, each named. */
export function firstDifference(left: string, right: string, names: readonly [string, string]): string {
  const from = Math.max(commonPrefixLength(left, right) - CONTEXT_LENGTH, 0);
  const show = (text: string): string => JSON.stringify(text.slice(from, from + SHOWN_LENGTH));
  return `${names[0]} ${show(left)}, ${names[1]} ${show(right)}`;
}

/** A character reference or entity as the character it stands for, but for the markup characters. */
function unescaped(text: string): string {
  return text
    .replaceAll(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => `&#${Number.parseInt(hex, 16)};`)
    .replaceAll('&quot;', '&#34;')
    .replaceAll('&nbsp;', '&#160;')
    .replaceAll(/&#(\d+);/g, (whole: string, code: string) =>
      Number(code) > ASCII_LIMIT ? String.fromCodePoint(Number(code)) : whole
    );
}

/** A DOCTYPE with its name in lower case, its parts a space apart and nothing after it. */
function normalizedDoctype(text: string): string {
  return text.replace(/<!DOCTYPE\s([^>]*)>\s*/i, (_, declared: string) => {
    const [name = '', ...rest] = declared.trimStart().split(/\s+/);
    return `<!DOCTYPE ${[name.toLowerCase(), ...rest].join(' ')}>`;
  });
}

/** An attribute or a declaration in a start tag whose parts are a space apart. */
const ATTRIBUTE = /\s[^\s=]+="[^"]*"/g;

/** A start tag with its attributes and declarations in name order, and no space before its end. */
function sortedTag(tag: string): string {
  const sorted = (tag.match(ATTRIBUTE) ?? []).toSorted(byCodeUnit);
  return tag.replaceAll(ATTRIBUTE, () => sorted.shift() ?? '').replace(/\s(\/?>)$/, '$1');
}

/** The ways two serializations of one tree may differ, each with what makes texts that differ only so the same. */
const SERIALIZATION_DIFFERENCES: readonly (readonly [string, (text: string) => string])[] = [
  ['an XML declaration', (text) => text.replace(/^<\?xml[^>]*\?>\s*/, '')],
  ['the form of character references', unescaped],
  ['the case or layout of the DOCTYPE', normalizedDoctype],
  ['a DOCTYPE only one writes', (text) => text.replace(/^<!DOCTYPE html>/, '')],
  ['line breaks inside tags', (text) => text.replaceAll(/<[^<>!?][^<>]*>/g, (tag) => tag.replaceAll(/\s+/g, ' '))],
  ['indentation', (text) => text.replaceAll(/>\s+</g, '><').replaceAll(/\s+/g, ' ')],
  [
    'the quotes around attribute values',
    (text) => text.replaceAll(/='([^'<>]*)'/g, (_, value: string) => `="${value.replaceAll('"', '&#34;')}"`),
  ],
  ['the order of attributes or declarations', (text) => text.replaceAll(/<[^<>!?/][^<>]*>/g, (tag) => sortedTag(tag))],
];

/** The serialization differences that, taken away in turn, bring two texts together; undefined when they stay apart. */
export function serializationDifferences(left: string, right: string): string | undefined {
  const causes: string[] = [];
  let [normalizedLeft, normalizedRight] = [left, right];
  for (const [cause, normalize] of SERIALIZATION_DIFFERENCES) {
    const [nextLeft, nextRight] = [normalize(normalizedLeft), normalize(normalizedRight)];
    // A step counts when it brings the two closer: it changes one of them and not both alike.
    const isCloser =
      (nextLeft !== normalizedLeft || nextRight !== normalizedRight) &&
      (nextLeft === nextRight ||
        commonPrefixLength(nextLeft, nextRight) > commonPrefixLength(normalizedLeft, normalizedRight));
    if (isCloser) causes.push(cause);
    [normalizedLeft, normalizedRight] = [nextLeft, nextRight];
    if (normalizedLeft === normalizedRight) return causes.join(', ');
  }
  return undefined;
}

/** How two results that are XML differ: in how one tree is written, in prefixes, in whitespace, or in content. */
export function xmlDifference(left: Output, right: Output, names: readonly [string, string]): string {
  const [leftTree, rightTree] = [left.tree ?? left.text ?? '', right.tree ?? right.text ?? ''];
  const causes = serializationDifferences(left.text ?? '', right.text ?? '');
  const shown = firstDifference(left.text ?? '', right.text ?? '', names);
  if (causes !== undefined) return `The same result, written differently: ${causes}. ${shown}`;
  if (leftTree === rightTree || xmlEqual(leftTree, rightTree)) return `The same tree, serialized differently. ${shown}`;
  if (xmlEqual(leftTree, rightTree, { ignorePrefixes: true }))
    return `The same tree but for namespace prefixes or declarations. ${shown}`;
  if (xmlEqual(leftTree, rightTree, { ignorePrefixes: true, ignoreLayout: true }))
    return `The same tree but for whitespace between elements. ${shown}`;
  return `Different results. ${shown}`;
}
