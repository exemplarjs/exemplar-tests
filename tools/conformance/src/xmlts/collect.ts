/** The XML suite, run by every XML parser. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { type Configuration, type Outcome, XML_PARSER_FACTORIES, type XmlParser } from '@exemplarjs/adapters';
import { sourceOf } from '@exemplarjs/test-common';
import { unmetNote } from '../claims.ts';
import { type Output, capped } from '../records.ts';
import type { Suite } from '../suite.ts';
import { type XmltsTest, readXmltsTests } from './catalog.ts';
import { applies, failureReason, outputMatches } from './verdict.ts';

/** Every configuration the suite runs under. */
export const CONFIGURATIONS: readonly Configuration[] = ['standalone', 'external', 'validating'];

/** A test under one configuration, with its path relative to the suite's folder. */
export type ConfiguredTest = XmltsTest & { readonly configuration: Configuration; readonly relativePath: string };

/** The collection a test belongs to: its folder below the suite, and for eduni's the folder below that. */
function collectionOf({ relativePath }: ConfiguredTest): string {
  const [first = '', second = ''] = relativePath.split(path.sep);
  return first === 'eduni' ? `eduni ${second}` : first;
}

/** What a parser made of a document, as processors are compared by. */
export function outputOf(outcome: Outcome, configuration: Configuration): Output {
  if (!outcome.accepted) return { verdict: 'rejected', message: outcome.message };
  const isInvalid = configuration === 'validating' && outcome.validityErrors > 0;
  return { verdict: isInvalid ? 'accepted, invalid' : 'accepted', text: capped(outcome.canonical) };
}

/** Parses a test's document with a parser, as the suite runs it. */
export function parseTest(parser: XmlParser, test: ConfiguredTest, root: string): Outcome | Promise<Outcome> {
  const { path: file, configuration, namespaceAware } = test;
  return parser.parse(sourceOf(file), configuration, 'second', { namespaceAware, root });
}

/** How the suite is run, under every configuration, whatever the parser claims. */
export const suite: Suite<ConfiguredTest, Outcome> = {
  id: 'xmlts',
  readTests(root) {
    const tests = readXmltsTests(root).map((test) => ({ ...test, relativePath: path.relative(root, test.path) }));
    return CONFIGURATIONS.flatMap((configuration) => tests.map((test) => ({ ...test, configuration })));
  },
  entry(test) {
    const { type, id: name, configuration } = test;
    return { category: collectionOf(test), group: `${type}, ${configuration}`, name, configuration };
  },
  exclusionReason: (test, { edition }) =>
    applies(test, edition) ? undefined : `for other editions of XML 1.0 than edition ${edition}`,
  runnerFactories: Object.fromEntries(
    Object.entries(XML_PARSER_FACTORIES).map(([name, factory]) => [
      name,
      ({ root }) => {
        const parser = factory();
        return { run: (test) => parseTest(parser, test, root) };
      },
    ])
  ),
  judge(test, outcome, { processor }) {
    const expected = test.expectedOutput === undefined ? undefined : readFileSync(test.expectedOutput, 'utf8');
    const matched = outputMatches(test, test.configuration, outcome, expected);
    const reason = failureReason(test, test.configuration, outcome, {
      matched,
      requireLocation: processor === 'exemplar',
    });
    return { reason, output: outputOf(outcome, test.configuration) };
  },
  // A failure under a configuration the parser cannot be run in is not its failure to parse.
  unmetNotes: ({ configuration }, claims) =>
    claims.configurations.includes(configuration) ? [] : [unmetNote(claims, configuration)],
};
