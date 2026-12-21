/** Catalog resolution: every lookup in `lookups.json`, as exemplar and the JDK's `javax.xml.catalog` answer it. */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { catalogResolver } from '@exemplarjs/catalog';
import { Harness, messageOf, readJson } from '@exemplarjs/test-common';
import { PACKAGE } from '../paths.ts';
import { JDK } from '../processor.ts';
import type { Suite } from '../suite.ts';

/** One lookup, as `lookups.json` gives it: an external identifier, or a URI reference against a base. */
interface CatalogTest {
  readonly id: string;
  /** The catalog files, by their names in the fixture directory, and once read by their URIs. */
  readonly files: readonly string[];
  readonly prefer?: 'public' | 'system';
  readonly defer?: boolean;
  readonly kind: 'entity' | 'uri';
  readonly publicId?: string;
  readonly systemId?: string;
  readonly href?: string;
  readonly base?: string;
}

/** What stands for an absent field in a request to the JDK harness. */
const NONE = '-';

/** An answer in the form both sides are compared in: a URI as WHATWG URLs spell it, so that the JDK's `file:/` and exemplar's `file:///` agree. */
function toComparable(answer: string): string {
  const uri = /^match (.*)$/s.exec(answer)?.[1];
  if (uri !== undefined) return `match ${URL.parse(uri)?.href ?? uri}`;
  return /circular|leads back/i.test(answer) ? 'error: circular' : answer;
}

/** What exemplar's catalog gives a lookup: `match URI`, `none` or `error MESSAGE`. */
function exemplarAnswer(lookup: CatalogTest): string {
  const { files, prefer = 'public', defer = true, kind, publicId, systemId, href = '', base } = lookup;
  try {
    const resolver = catalogResolver({ files, prefer, defer });
    const found = kind === 'entity' ? resolver.matchEntity(publicId, systemId) : resolver.matchURI(href, base);
    return found === undefined ? 'none' : `match ${found}`;
  } catch (error) {
    return `error ${messageOf(error)}`;
  }
}

/** How the comparison is run. */
export const suite: Suite<CatalogTest, string> = {
  id: 'catalog',
  root: () => path.join(PACKAGE, 'test', 'fixtures', 'catalogs'),
  readTests: (root) =>
    readJson<CatalogTest[]>(root, 'lookups.json').map((lookup) => ({
      ...lookup,
      files: lookup.files.map((file) => pathToFileURL(path.join(root, file)).href),
    })),
  entry: ({ id, kind }) => ({ category: 'Lookups', group: kind, name: id }),
  runnerFactories: {
    exemplar: () => ({ run: exemplarAnswer }),
    [JDK]: () => {
      const harness = new Harness('xml.CatalogHarness');
      return {
        run({ files, prefer = 'public', defer = true, kind, publicId = NONE, systemId, href, base = NONE }) {
          return harness.ask(prefer, `${defer}`, files.join(' '), kind, publicId, systemId ?? href ?? NONE, base);
        },
      };
    },
  },
  judge: (_lookup, answer) => ({ output: { verdict: toComparable(answer) } }),
};
