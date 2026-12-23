import type { Acceptance, Configuration, Outcome } from '@exemplarjs/adapters';
import type { XmltsTest } from './catalog.ts';

/** Whether a test applies to an edition of XML 1.0: one that lists no editions applies to all. */
export function applies(test: XmltsTest, edition = '5'): boolean {
  return test.editions === undefined || test.editions.includes(edition);
}

/** The sections and productions of XML 1.0 and 1.1 where each validity constraint applies, by exemplar's code. */
const CONSTRAINT_SECTIONS: Readonly<Record<string, readonly string[]>> = {
  VC_ROOT_ELEMENT: ['2.8', '[28]'],
  VC_PE_NESTING: ['2.8', '[29]', '3.2.1', '[49]', '[50]', '3.2.2', '[51]', '3.4', '[62]', '[63]'],
  VC_STANDALONE: ['2.9', '[32]'],
  // Element Valid checks content against the models that 3.2.1 and 3.2.2 define.
  VC_ELEMENT_VALID: ['3', '[39]', '3.2.1', '3.2.2'],
  VC_ATTRIBUTE_TYPE: ['3.1', '[41]'],
  VC_UNIQUE_ELEMENT_TYPE: ['3.2', '[45]'],
  VC_NO_DUPLICATE_TYPES: ['3.2.2', '[51]'],
  VC_ID: ['3.3.1', '[56]'],
  VC_ONE_ID: ['3.3.1', '[56]'],
  VC_ID_DEFAULT: ['3.3.1', '[56]'],
  VC_IDREF: ['3.3.1', '[56]'],
  VC_ENTITY_NAME: ['3.3.1', '[56]'],
  VC_NAME_TOKEN: ['3.3.1', '[56]'],
  VC_NOTATION_ATTRIBUTES: ['3.3.1', '[58]'],
  VC_ONE_NOTATION: ['3.3.1', '[58]'],
  VC_NOTATION_EMPTY: ['3.3.1', '[58]'],
  VC_DUPLICATE_TOKENS: ['3.3.1', '[58]', '[59]'],
  VC_ENUMERATION: ['3.3.1', '[59]'],
  VC_REQUIRED_ATTRIBUTE: ['3.3.2', '[60]'],
  VC_DEFAULT_SYNTAX: ['3.3.2', '[60]'],
  VC_FIXED_DEFAULT: ['3.3.2', '[60]'],
  VC_ENTITY_DECLARED: ['4.1', '[68]', '[69]'],
  VC_NOTATION_DECLARED: ['4.2.2', '[76]'],
  VC_UNIQUE_NOTATION: ['4.7', '[82]'],
};

/** Every section some validity constraint applies to. */
const ALL_CONSTRAINT_SECTIONS = new Set(Object.values(CONSTRAINT_SECTIONS).flat());

/** Where an invalid test's validity error must come from: 2.8 when it has no DTD, else the constrained parts its SECTIONS name. */
function expectedSections(test: XmltsTest): string[] {
  // The sections of Namespaces tests are the Namespaces recommendation's.
  if (!test.recommendation.startsWith('XML')) return [];
  if (test.hasDoctype === false) return ['2.8'];
  return test.sections.split(/[\s,]+/).filter((section) => ALL_CONSTRAINT_SECTIONS.has(section));
}

/** What is wrong with the validity errors reported in an accepted document: some in a valid one, or none from the sections an invalid one tests. */
function validityProblem(test: XmltsTest, outcome: Acceptance): string | undefined {
  if (test.type === 'valid')
    return outcome.validityErrors > 0 ? 'reported a validity error in a valid document' : undefined;
  if (outcome.validityErrors === 0) return 'reported no validity error in an invalid document';
  const expected = expectedSections(test);
  const codes = outcome.validityCodes;
  if (codes === undefined || expected.length === 0) return undefined;
  if (codes.some((code) => CONSTRAINT_SECTIONS[code]?.some((section) => expected.includes(section)))) return undefined;
  return `reported no validity error from ${expected.join(' or ')}: ${codes.join(', ')}`;
}

/** Whether a rejection carries everything the location rule asks for. */
function hasFullLocation(outcome: Outcome): boolean {
  if (outcome.accepted) return true;
  const { code, line, column, systemId } = outcome;
  return code !== undefined && (line ?? 0) >= 1 && (column ?? 0) >= 1 && systemId !== undefined;
}

/** Whether an accepted document's canonical output is the expected one; undefined where the rules ask for no comparison. */
export function outputMatches(
  test: XmltsTest,
  configuration: Configuration,
  outcome: Outcome,
  expected: string | undefined
): boolean | undefined {
  if (!outcome.accepted || expected === undefined) return undefined;
  if (configuration === 'standalone' && test.entities !== 'none') return undefined;
  return outcome.canonical === expected;
}

/**
 * Why a test fails under a configuration, by the table in testing.md, given whether its output matched; undefined when
 * it passes. `requireLocation` asks every rejection for a code, a line and column of at least 1, and a system id.
 */
export function failureReason(
  test: XmltsTest,
  configuration: Configuration,
  outcome: Outcome,
  { matched, requireLocation }: { readonly matched?: boolean | undefined; readonly requireLocation?: boolean } = {}
): string | undefined {
  if (test.type === 'error') return undefined;
  if (test.type === 'not-wf') {
    if (outcome.accepted && (configuration !== 'standalone' || test.entities === 'none'))
      return 'accepted a document that is not well-formed';
    return requireLocation && !hasFullLocation(outcome) ? 'rejected without a full location' : undefined;
  }
  if (!outcome.accepted) return `rejected: ${outcome.message}`;
  const problem = configuration === 'validating' ? validityProblem(test, outcome) : undefined;
  return problem ?? (matched === false ? 'output differs from the expected output' : undefined);
}
