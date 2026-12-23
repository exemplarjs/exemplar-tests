/** Canonical XML: every well-formed XML 1.0 document of the XML suite, by each method, as exemplar and libxml2 write it. */
import { xmllintCanonical } from '@exemplarjs/adapters';
import { sourceOf } from '@exemplarjs/test-common';
import { type CanonicalResult, canonicalOf, outputOf } from '../canonical.ts';
import { factoryBelow } from '../factory.ts';
import type { Suite } from '../suite.ts';
import { suiteRoot } from '../suites.ts';
import { readXmltsTests } from '../xmlts/catalog.ts';

/** The methods compared, each of which xmllint has an option for. */
const METHODS = ['c14n', 'c14n11', 'exc-c14n'] as const;

/** A document to canonicalize, and the method to do it by. */
interface C14nTest {
  readonly id: string;
  readonly path: string;
  readonly method: (typeof METHODS)[number];
}

/** How the comparison is run. */
export const suite: Suite<C14nTest, CanonicalResult> = {
  id: 'c14n',
  root: () => suiteRoot('xmlts'),
  readTests: (root) =>
    readXmltsTests(root)
      .filter(
        ({ type, version, namespaceAware }) =>
          ['valid', 'invalid'].includes(type) && version !== '1.1' && namespaceAware
      )
      .flatMap(({ id, path }) => METHODS.map((method) => ({ id, path, method }))),
  entry: ({ id, method }) => ({ category: method, group: 'Documents', name: id }),
  runnerFactories: {
    exemplar: ({ root }) => {
      const factory = factoryBelow(root);
      return { run: ({ path, method }) => canonicalOf(factory, sourceOf(path), method) };
    },
    libxml2: () => ({
      async run({ path, method }) {
        const canonical = await xmllintCanonical(path, method);
        return canonical === undefined ? { message: 'xmllint failed' } : { canonical };
      },
    }),
  },
  judge: (_test, result) => ({ output: outputOf(result) }),
};
