/** Results that are documents in canonical form, for the suites whose processors are compared by it. */
import { type CanonicalizeOptions, canonicalize } from '@exemplarjs/canonical';
import { type Source, XMLError, type XMLInputFactory } from '@exemplarjs/xml';
import { type Output, capped } from './records.ts';

/** A document's canonical form, or why it was rejected. */
export type CanonicalResult = { readonly canonical: string } | { readonly message: string };

/** A document's canonical form as exemplar writes it, with comments, or why exemplar rejects it. */
export function canonicalOf(
  factory: XMLInputFactory,
  source: Source,
  method: CanonicalizeOptions['method'] = 'exc-c14n'
): CanonicalResult {
  try {
    return { canonical: canonicalize(factory.createStreamReader(source), { method, comments: true }) };
  } catch (error) {
    if (error instanceof XMLError) return { message: error.message };
    throw error;
  }
}

/** A result as processors are compared by. */
export function outputOf(result: CanonicalResult): Output {
  if ('message' in result) return { verdict: 'rejected', message: result.message };
  return { verdict: 'accepted', text: capped(result.canonical) };
}
