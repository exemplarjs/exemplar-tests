import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { claimsOf, unmetNotes } from '../../src/claims.ts';
import { EXEMPLAR_PLATFORM, readDomTests, runDomTest } from '../../src/dom/test-pages.ts';
import { PACKAGE } from '../../src/paths.ts';
import { type Reasons, readDisputedTests, readExpectedFailures } from '../../src/ratchet.ts';
import { suiteRoot } from '../../src/suites.ts';
import { TECHNOLOGIES } from '../../src/technologies.ts';
import { readXIncludeTests, exclusionReason } from '../../src/xinclude/catalog.ts';
import { readXmlIdTests } from '../../src/xml-id/catalog.ts';
import { CATALOG_CORRECTIONS, readXmltsTests } from '../../src/xmlts/catalog.ts';
import { applies } from '../../src/xmlts/verdict.ts';
import { INVENTED_PREFIX_TESTS } from '../../src/xslt30/assertions.ts';

const report = readFileSync(path.join(PACKAGE, 'exceptions.md'), 'utf8');
const [, failuresSection = '', disputedSection = '', notApplicableSection = '', correctionsSection = ''] = report.split(
  /^## (?:Expected failures|Disputed tests|Tests that do not apply|Catalog corrections)$/m
);

/** The tests a section of the report names: the first cell of each table row, in backticks, linked or not. */
function testNamesIn(section: string): string[] {
  return [...section.matchAll(/^\| \[?`([^`]+)`/gm)].map((match) => match[1] as string).toSorted();
}

/** The names of the tests a list holds, each once, in order. */
function listedNames(reasons: Reasons): string[] {
  const names = Object.keys(reasons).map((key) => {
    const segments = key.split('/');
    // xmlts/<id>/<configuration> and xinclude/<id> name the test second; dom/<level>/core/<test> last.
    return segments[0] === 'dom' ? (segments.at(-1) as string) : (segments[1] as string);
  });
  return [...new Set(names)].toSorted();
}

/** The DOM tests the harness skips, because they ask for a setting exemplar's test builder cannot give. */
function skippedDomTests(root: string): string[] {
  return readDomTests(root)
    .filter((test) => readFileSync(test.path, 'utf8').includes('setImplementationAttribute('))
    .filter((test) => 'skipped' in (runDomTest(root, test, EXEMPLAR_PLATFORM) ?? {}))
    .map((test) => test.name);
}

describe('exceptions.md', () => {
  it('names every expected failure, and no other test, under "Expected failures"', () => {
    expect(testNamesIn(failuresSection)).toEqual(listedNames(readExpectedFailures()));
  });

  it.each([
    ['expected-failures.json', readExpectedFailures()],
    ['disputed-tests.json', readDisputedTests()],
  ])('is held to lists whose keys all name a suite the run knows: %s', (_, reasons) => {
    const suites = new Set(TECHNOLOGIES.map((technology) => technology.id));
    expect(Object.keys(reasons).filter((key) => !suites.has(key.split('/', 1)[0] as string))).toEqual([]);
  });

  it('names every disputed test, and no other test, under "Disputed tests"', () => {
    expect(testNamesIn(disputedSection)).toEqual(listedNames(readDisputedTests()));
  });

  it('names every test that does not apply and is not disputed, and no other test, under "Tests that do not apply"', async () => {
    const xmlts = readXmltsTests(await suiteRoot('xmlts')).filter((test) => !applies(test));
    const dom = skippedDomTests(await suiteRoot('dom'));
    const claims = claimsOf('exemplar', 'xinclude');
    const xinclude = readXIncludeTests(await suiteRoot('xinclude')).filter(
      (test) => exclusionReason(test) !== undefined || unmetNotes(claims, test.features).length > 0
    );
    const xmlId = readXmlIdTests(await suiteRoot('xml-id')).filter((test) => test.features.includes('schema'));
    const disputed = new Set(listedNames(readDisputedTests()));
    const names = [...xmlts, ...xinclude, ...xmlId].map((test) => test.id).concat(dom);
    expect(testNamesIn(notApplicableSection)).toEqual(names.filter((name) => !disputed.has(name)).toSorted());
  }, 60_000);

  it('names every catalog correction, and no other test, under "Catalog corrections"', () => {
    const corrected = [...Object.keys(CATALOG_CORRECTIONS), ...INVENTED_PREFIX_TESTS];
    expect(testNamesIn(correctionsSection)).toEqual(corrected.toSorted());
  });
});
