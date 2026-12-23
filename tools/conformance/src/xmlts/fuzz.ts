/** Mutates suite documents, compares exemplar's verdicts with libxml2's, read through libxmljs4, and writes `reports/fuzz.{md,json}` for triage. */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fc } from '@fast-check/vitest';
import { exemplarAdapter, libxmljs4Adapter as libxmljs4 } from '@exemplarjs/adapters';
import { blocks, sourceOf, textTable, writeJson } from '@exemplarjs/test-common';
import { REPORTS } from '../paths.ts';
import { truncatedCell } from '../report/markdown.ts';
import { suiteRoot } from '../suites.ts';
import { type XmltsTest, readXmltsTests } from './catalog.ts';
import { type Mutation, mutate, mutations } from './mutate.ts';

/** Kinds of disagreement known to be libxml2's, by what either side says, with the reason. */
const KNOWN_DISAGREEMENTS: readonly [RegExp, string][] = [
  [
    /is not a valid URI/,
    'libxml2 rejects a namespace name that is not a URI, which Namespaces 1.0 does not make an error',
  ],
  [
    /Invalid URI/,
    'libxml2 rejects a system identifier that is not a URI; §4.2.2 allows any characters and escapes them',
  ],
  [/Expected whitespace after <!DOCTYPE/, 'libxml2 accepts <!DOCTYPE without the whitespace production 28 requires'],
  [/is not a qualified name/, 'libxml2 does not check that names in DTD declarations are QNames (Namespaces 1.0 §7)'],
  [/U\+0000 is not allowed/, 'libxml2 takes a NUL character for the end of the document'],
  [/U\+00(7F|8[0-46-9A-F]|9[0-9A-F]) is not allowed/, "libxml2 does not apply XML 1.1's restricted characters"],
  [
    /PEReference: .*not found/,
    'libxml2 makes a reference to an undeclared parameter entity fatal, which §4.1 makes a validity error here',
  ],
  [
    /Fragment not allowed/,
    'A fragment identifier in a system identifier is an error (§4.2.2), which libxml2 makes fatal',
  ],
  [/Expected a notation name/, 'libxml2 accepts NDATA followed by whitespace and no notation name (production 76)'],
  [/Empty XML namespace is not allowed/, 'libxml2 lacks Namespaces 1.1, in which xmlns:p="" undeclares a prefix'],
  [
    /The bytes are not legal utf-16/,
    'libxml2 ignores bytes at the end of a UTF-16 document that are not a whole character',
  ],
];

/** A mutated document on which exemplar and libxml2 give different verdicts, with what reproduces it. */
interface Disagreement {
  readonly id: string;
  readonly mutations: readonly Mutation[];
  readonly exemplar: string;
  readonly libxml2: string;
  /** Why the disagreement needs no work, when it is of a kind known to be libxml2's. */
  readonly knownReason?: string | undefined;
}

/** The verdicts on a document's bytes under `standalone`, unless they agree. */
async function findDisagreement(test: XmltsTest, mutations: readonly Mutation[]): Promise<Disagreement | undefined> {
  const { bytes, systemId } = sourceOf(test.path);
  const source = { bytes: mutate(bytes, mutations), systemId };
  const options = { namespaceAware: test.namespaceAware };
  const ours = await exemplarAdapter.parse(source, 'standalone', 'second', options);
  const theirs = await libxmljs4.parse(source, 'standalone', 'second', options);
  if (ours.accepted === theirs.accepted) return undefined;
  const [exemplar = '', libxml2 = ''] = [ours, theirs].map((outcome) =>
    outcome.accepted ? 'accepted' : `rejected: ${outcome.message}`
  );
  const knownReason = KNOWN_DISAGREEMENTS.find(([pattern]) => pattern.test(exemplar) || pattern.test(libxml2))?.[1];
  return { id: test.id, mutations, exemplar, libxml2, knownReason };
}

/** How many seeds a run picks from when none is given: those fast-check takes, the positive 32-bit integers. */
const SEED_COUNT = 2_147_483_648;

const { values } = parseArgs({ options: { runs: { type: 'string', default: '2000' }, seed: { type: 'string' } } });
const runs = Number(values.runs);
const seed = values.seed === undefined ? Date.now() % SEED_COUNT : Number(values.seed);
const tests = readXmltsTests(await suiteRoot('xmlts'));
// Documents the two already disagree on are left out, as the suite's own run reports those.
const unmutatedDisagreements = new Map<string, Promise<Disagreement | undefined>>();
const disagreements: Disagreement[] = [];
for (const [index, mutationList] of fc.sample(fc.tuple(fc.nat(tests.length - 1), mutations), { numRuns: runs, seed })) {
  const test = tests[index] as XmltsTest;
  // eslint-disable-next-line no-await-in-loop -- one document at a time, in the order the seed gives
  if (await unmutatedDisagreements.getOrInsertComputed(test.id, () => findDisagreement(test, []))) continue;
  // eslint-disable-next-line no-await-in-loop -- one document at a time, in the order the seed gives
  const found = await findDisagreement(test, mutationList);
  if (found !== undefined) disagreements.push(found);
}
const { triage = [], known = [] } = Object.groupBy(disagreements, (each) => (each.knownReason ? 'known' : 'triage'));
const summary = `${runs} mutated suite documents, seed ${seed}, against libxmljs4 ${libxmljs4.version}: ${disagreements.length} disagreements, ${triage.length} to triage.`;
const rows = [...triage, ...known].map((disagreement) => [
  disagreement.id,
  ...[
    JSON.stringify(disagreement.mutations),
    disagreement.exemplar,
    disagreement.libxml2,
    disagreement.knownReason ?? '',
  ].map((text) => truncatedCell(text)),
]);
const table = textTable(['Test', 'Mutations', 'exemplar', 'libxml2', 'Known'], rows);
writeJson(path.join(REPORTS, 'fuzz.json'), { seed, runs, libxmljs4: libxmljs4.version, disagreements });
writeFileSync(path.join(REPORTS, 'fuzz.md'), `${blocks('# Fuzz differential', summary, table)}\n`);
console.log(summary);
for (const { id, exemplar, libxml2 } of triage) console.log(`  ${id}: exemplar ${exemplar}; libxml2 ${libxml2}`);
