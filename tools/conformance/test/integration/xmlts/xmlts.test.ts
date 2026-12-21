import { describe, expect, it } from 'vitest';
import type { TestRecord } from '../../../src/records.ts';
import { CONFIGURATIONS } from '../../../src/xmlts/collect.ts';
import { SUITE_TIMEOUT, collectRecords } from '../../helpers/records.ts';

/** A record's mark as one letter, so that a test's three configurations read as a word. */
const MARK_LETTERS: Readonly<Record<TestRecord['mark'], string>> = {
  pass: 'p',
  fail: 'f',
  unsupported: 'u',
  'not-applicable': '-',
  'not-run': 'n',
  disputed: 'd',
};

/** exemplar's marks, synchronously and asynchronously. */
const EXEMPLAR_MARKS: Readonly<Record<string, string>> = {
  'not-wf-sa-001': 'ppp',
  'not-wf-sa-003': 'ppp',
  'valid-sa-068': 'ppp',
  'invalid--002': 'ppp',
  'not-wf-sa-140': '---',
  'x-rmt-008b': 'ppp',
  // Its fault is in an external entity, which the corrected catalog entry says.
  'ibm-1-1-not-wf-P77-ibm77n13.xml': 'ppp',
};

/**
 * Each parser's marks on tests chosen for what they tell apart, one letter for each configuration in turn: standalone,
 * external, validating. A test a parser fails standalone is unsupported under the configurations it claims nothing for.
 */
const MARKS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  exemplar: EXEMPLAR_MARKS,
  'exemplar-async': EXEMPLAR_MARKS,
  // Read with the JDK's own parser, which reads valid-sa-068 as Xerces does not.
  'saxon-he': { 'valid-sa-068': 'ppp', 'invalid--002': 'ppp' },
  // The reference, of the fourth edition, so it runs the tests later editions retired and none of theirs.
  xerces: {
    'ibm-valid-P85-ibm85v01.xml': 'ppp',
    'valid-sa-068': 'fff',
    'invalid--002': 'ppp',
    'not-wf-sa-140': 'ppp',
    'x-rmt-008b': '---',
  },
};

/** Collects a processor's marks on some tests, as `MARKS` writes them. */
async function collectMarks(processor: string, names: readonly string[]): Promise<Record<string, string>> {
  const records = await collectRecords('xmlts', processor, names);
  const marks = new Map(records.map(({ name, configuration, mark }) => [`${name}/${configuration}`, mark]));
  const word = (name: string) =>
    CONFIGURATIONS.map((configuration) => MARK_LETTERS[marks.get(`${name}/${configuration}`) ?? 'not-run']).join('');
  return Object.fromEntries(names.map((name) => [name, word(name)]));
}

describe('the XML suite, under each configuration', () => {
  it.each(Object.entries(MARKS))(
    'records the expected marks for each test %s runs',
    async (processor, marks) => {
      expect(await collectMarks(processor, Object.keys(marks))).toEqual(marks);
    },
    SUITE_TIMEOUT
  );
});
