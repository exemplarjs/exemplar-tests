import type { Adapter, XmlParser } from '@exemplarjs/adapters';
import { sourceOf } from '@exemplarjs/test-common';
import type { Dataset } from './datasets.ts';

/** How much of each output a difference shows. */
const SHOWN_LENGTH = 40;

/** Summarizes where two outputs part. */
export function differenceDetail(actual: string, expected: string): string {
  let at = 0;
  while (at < actual.length && actual[at] === expected[at]) at++;
  return `at ${at}: got ${JSON.stringify(actual.slice(at, at + SHOWN_LENGTH))}, expected ${JSON.stringify(expected.slice(at, at + SHOWN_LENGTH))}`;
}

/** A parser's canonical output for a document, read as its dataset is, or undefined when it rejects the document. */
export async function canonicalOutput(
  parser: XmlParser & Pick<Adapter, 'checkOptions'>,
  file: string,
  { configuration, directory }: Pick<Dataset, 'configuration' | 'directory'>
): Promise<string | undefined> {
  try {
    const outcome = await parser.parse(sourceOf(file), configuration, 'first', {
      root: directory,
      ...parser.checkOptions,
    });
    return outcome.accepted ? outcome.canonical : undefined;
  } catch {
    return undefined;
  }
}
