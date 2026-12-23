/** The XInclude suite, run by exemplar and by the JDK's parser. */
import { Harness, sourceOf } from '@exemplarjs/test-common';
import { xincludeProcessor } from '@exemplarjs/xinclude';
import { type CanonicalResult, canonicalOf, outputOf } from '../canonical.ts';
import { unmetNotes } from '../claims.ts';
import { factoryBelow } from '../factory.ts';
import { JDK } from '../processor.ts';
import type { Suite } from '../suite.ts';
import { type XIncludeTest, readXIncludeTests, exclusionReason } from './catalog.ts';

/** How the suite is read, run and judged: each result in exclusive canonical form, which leaves out declarations no name uses, as results differ in them. */
export const suite: Suite<XIncludeTest, CanonicalResult> = {
  id: 'xinclude',
  readTests: readXIncludeTests,
  entry: ({ id, type }) => ({ category: (id.split('-')[0] ?? '').toLowerCase(), group: type, name: id }),
  exclusionReason,
  runnerFactories: {
    exemplar({ root }) {
      const factory = factoryBelow(root, { xinclude: xincludeProcessor() });
      return { run: (test) => canonicalOf(factory, sourceOf(test.path)) };
    },
    [JDK]({ root }) {
      const harness = new Harness('xml.JdkHarness');
      const builderAttributes = 'namespaceAware,expandEntityReferences,xinclude';
      return {
        async run(test) {
          const answer = await harness.ask<{ xml: string } | { message: string }>('xml', builderAttributes, test.path);
          return 'message' in answer ? answer : canonicalOf(factoryBelow(root), answer.xml);
        },
      };
    },
  },
  judge(test, result, { root }) {
    const output = outputOf(result);
    if (test.type === 'error') return { output, reason: 'message' in result ? undefined : 'raised no error' };
    if ('message' in result) return { output, reason: `rejected: ${result.message}` };
    const expected = canonicalOf(factoryBelow(root), sourceOf(test.expectedOutput as string));
    const isSame = 'canonical' in expected && result.canonical === expected.canonical;
    return { output, reason: isSame ? undefined : 'the result differs from the expected result' };
  },
  unmetNotes: ({ features }, claims) => unmetNotes(claims, features),
};
