/** Parses every XPath 3.1 test expression in QT3 with exemplar's parser, and reports where it disagrees with the expected result. */
import { parseArgs } from 'node:util';
import { XPathException } from '@exemplarjs/xpath';
import { parseXPath } from '@exemplarjs/xpath/internal';
import { suiteRoot } from '../suites.ts';
import { isMet, specExclusionReason } from './applicability.ts';
import { type Qt3Test, readQt3Tests } from './catalog.ts';

/** How many disagreements are printed, unless all are asked for. */
const MAX_SHOWN_DISAGREEMENTS = 50;

/** How much of an expression is printed with its disagreement. */
const EXPRESSION_LENGTH = 160;

/** The features the parser's grammar covers, or that say nothing of grammar; the others, such as static typing, change what a test expects. */
const GRAMMAR_FEATURES = [
  'feature:higherOrderFunctions',
  'feature:namespace-axis',
  'feature:infoset-dtd',
  'feature:advanced-uca-fallback',
];

/** What a test may give when it may give a value. */
const VALUE = 'a value';

/** The outcomes a test's assertion accepts: the code of each `error` branch of an `any-of`, `*` for any, and a value for any other. */
function expectedOutcomes({ result }: Qt3Test): Set<string> {
  const branches = result.name === 'any-of' ? result.children : [result];
  return new Set(branches.map(({ name, attributes }) => (name === 'error' ? (attributes.get('code') ?? '*') : VALUE)));
}

/** Whether a test accepts nothing but a syntax error. */
function acceptsOnlySyntaxError(test: Qt3Test): boolean {
  return [...expectedOutcomes(test)].every((outcome) => outcome === 'XPST0003');
}

/** Whether a test is for XPath 3.1, judged by its spec and grammar features alone. */
function isForXPath31({ dependencies }: Qt3Test): boolean {
  const features = dependencies.filter((dependency) => dependency.type === 'feature');
  return (
    specExclusionReason(dependencies) === undefined && features.every((feature) => isMet(feature, GRAMMAR_FEATURES))
  );
}

/** Why parsing disagrees with what a test expects, or undefined when it agrees. */
function disagreementReason(test: Qt3Test): string | undefined {
  try {
    parseXPath(test.expression);
    return acceptsOnlySyntaxError(test) ? 'parsed, but XPST0003 was expected' : undefined;
  } catch (error) {
    if (!(error instanceof XPathException)) throw error;
    const expected = expectedOutcomes(test);
    if (expected.has(error.code) || expected.has('*')) return undefined;
    return `${error.message}; expected ${[...expected].join(' or ')}`;
  }
}

const { values } = parseArgs({ options: { 'test-sets': { type: 'string' }, all: { type: 'boolean' } } });
const testSets = values['test-sets']?.split(',');
const tests = readQt3Tests(await suiteRoot('qt3'), (name) => testSets?.includes(name) ?? true).filter((test) =>
  isForXPath31(test)
);
const disagreements = tests.flatMap((test) => {
  const reason = disagreementReason(test);
  return reason === undefined ? [] : [{ test, reason }];
});
const shown = values.all === true ? disagreements : disagreements.slice(0, MAX_SHOWN_DISAGREEMENTS);
for (const { test, reason } of shown) {
  console.log(
    `${test.testSet} ${test.name}\n  ${test.expression.replaceAll(/\s+/g, ' ').slice(0, EXPRESSION_LENGTH)}\n  ${reason}`
  );
}
const syntaxErrorCount = tests.filter((test) => acceptsOnlySyntaxError(test)).length;
console.log(
  `${tests.length - disagreements.length} of ${tests.length} XPath 3.1 test expressions parse as QT3 expects, ${syntaxErrorCount} of them syntax errors; ${disagreements.length} disagree`
);
// Any disagreement fails the run, so CI catches it.
if (disagreements.length > 0) process.exitCode = 1;
