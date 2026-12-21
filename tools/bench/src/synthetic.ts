/** Average attributes per element, the chance that an element holds text, that a text run holds a predefined entity
 * reference, and that a word is non-ASCII: close to typical technical documentation. */
export const ATTRIBUTES_PER_ELEMENT = 1.2;
export const TEXT_PROBABILITY = 0.6;
const ENTITY_PROBABILITY = 0.05;

/** The most attributes an element has, and how many numbers an attribute value ends with. */
const MAX_ATTRIBUTES = 8;
const VALUE_NUMBER_RANGE = 1000;

/** How many words a text run has: at least the first, and up to the second more. */
const MIN_WORDS = 3;
const EXTRA_WORDS_RANGE = 12;

/** How deep elements nest at most, and the chance an open element closes before the next starts. */
const MAX_DEPTH = 12;
const CLOSE_PROBABILITY = 0.35;
const NON_ASCII_PROBABILITY = 0.01;

/** The scaling series' sizes, in elements. */
const HUNDRED_THOUSAND = 100_000;
const MILLION = 1_000_000;
export const SCALING_SERIES = [HUNDRED_THOUSAND, MILLION] as const;

const WORDS = ['data', 'module', 'step', 'warning', 'para', 'figure', 'value', 'item', 'title', 'note'];
const NON_ASCII_WORDS = ['Größe', 'café', 'naïve', 'Ωmega', '数据', 'ключ'];
const ELEMENT_NAMES = ['para', 'title', 'item', 'step', 'note', 'list', 'table', 'entry', 'ref', 'emphasis'];

/** mulberry32's constants: its increment, its shifts and its multiplier, and the range of a 32-bit unsigned integer. */
const INCREMENT = 0x6d_2b_79_f5;
const FIRST_SHIFT = 15;
const SECOND_SHIFT = 7;
const MULTIPLIER = 61;
const THIRD_SHIFT = 14;
const UINT32_RANGE = 4_294_967_296;

/** A small seeded generator (mulberry32), so every run builds the same document. */
function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    // eslint-disable-next-line prefer-math-trunc -- wraps to 32 bits, as mulberry32 needs and Math.trunc does not
    state = (state + INCREMENT) | 0;
    let t = Math.imul(state ^ (state >>> FIRST_SHIFT), 1 | state);
    t = (t + Math.imul(t ^ (t >>> SECOND_SHIFT), MULTIPLIER | t)) ^ t;
    return ((t ^ (t >>> THIRD_SHIFT)) >>> 0) / UINT32_RANGE;
  };
}

/** Picks one item of a list. */
function pick<T>(next: () => number, list: readonly T[]): T {
  return list[Math.floor(next() * list.length)] ?? (list[0] as T);
}

/** Builds a start tag with a random number of attributes. */
function startTag(name: string, next: () => number): string {
  let tag = `<${name}`;
  for (let a = 0; next() < ATTRIBUTES_PER_ELEMENT / (ATTRIBUTES_PER_ELEMENT + 1) && a < MAX_ATTRIBUTES; a++) {
    tag += ` a${a}="${pick(next, WORDS)}${Math.floor(next() * VALUE_NUMBER_RANGE)}"`;
  }
  return `${tag}>`;
}

/** Builds a run of words, some non-ASCII, some with entity references. */
function textRun(next: () => number): string {
  const words = Array.from({ length: MIN_WORDS + Math.floor(next() * EXTRA_WORDS_RANGE) }, () =>
    pick(next, next() < NON_ASCII_PROBABILITY ? NON_ASCII_WORDS : WORDS)
  );
  if (next() < ENTITY_PROBABILITY) words.push('&amp;', '&lt;x&gt;');
  return words.join(' ');
}

/** Builds a synthetic document of a number of elements from a fixed seed. */
export function generateSyntheticDocument(elements: number): string {
  const next = mulberry32(1);
  const chunks = ['<?xml version="1.0" encoding="UTF-8"?>\n<doc>\n'];
  const openElements: string[] = [];
  for (let element = 1; element < elements; element++) {
    while (openElements.length > 0 && (openElements.length > MAX_DEPTH || next() < CLOSE_PROBABILITY))
      chunks.push(`</${openElements.pop()}>\n`);
    const name = pick(next, ELEMENT_NAMES);
    chunks.push(startTag(name, next));
    if (next() < TEXT_PROBABILITY) chunks.push(textRun(next));
    openElements.push(name);
  }
  while (openElements.length > 0) chunks.push(`</${openElements.pop()}>\n`);
  chunks.push('</doc>\n');
  return chunks.join('');
}
