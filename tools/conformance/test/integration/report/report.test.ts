import { describe, expect, it } from 'vitest';
import { anchor } from '@exemplarjs/test-common';
import { type ProcessorResults, type TestRecord, capped, classified } from '../../../src/records.ts';
import { isSameOutput, tabulate } from '../../../src/report/differences.ts';
import { counts, markCell, escapeCell, score, tally } from '../../../src/report/markdown.ts';
import { serializationDifferences, xmlDifference } from '../../../src/report/xml-differences.ts';
import { technologyOf } from '../../../src/technologies.ts';

const XSLT = technologyOf('xslt30');

/** One processor's results for the XSLT suite. */
function createResults(processor: string, records: readonly Partial<TestRecord>[]): ProcessorResults {
  const filled = records.map((record) => ({ category: 'insn', group: 'copy', name: 'copy-1', ...record }));
  return { technology: XSLT.id, processor, title: processor, version: '1', records: filled as TestRecord[] };
}

/** The status of the difference between exemplar's record and Saxon-HE's for one test. */
function statusOf(ours: Partial<TestRecord>, theirs: Partial<TestRecord>): string | undefined {
  const [row] = tabulate(XSLT, [createResults('exemplar', [ours]), createResults('saxon-he', [theirs])]);
  return row?.difference?.status;
}

/** An output with a result and its text. */
const createOutput = (text: string) => ({ verdict: 'result', text });

describe('comparing outputs', () => {
  it('takes outputs to be the same when verdicts match and texts match where both have one', () => {
    expect(isSameOutput(createOutput('<a/>'), createOutput('<a/>'))).toBe(true);
    expect(isSameOutput(createOutput('<a/>'), createOutput('<b/>'))).toBe(false);
    expect(isSameOutput(createOutput('<a/>'), { verdict: 'result' })).toBe(true);
    expect(isSameOutput(createOutput('<a/>'), { verdict: 'error XTDE0540' })).toBe(false);
  });

  it('gives a difference between exemplar and the reference its status', () => {
    const [pass, fail] = [{ mark: 'pass' }, { mark: 'fail' }] as const;
    expect(statusOf({ ...pass, output: createOutput('a') }, { ...pass, output: createOutput('a') })).toBeUndefined();
    expect(statusOf({ ...pass, output: createOutput('a') }, { ...pass, output: createOutput('b') })).toBe('allowed');
    expect(statusOf({ ...pass, output: createOutput('a') }, { ...fail, output: createOutput('b') })).toBe('suite');
    expect(statusOf({ ...fail, output: createOutput('a') }, { ...pass, output: createOutput('b') })).toBe('triage');
    expect(
      statusOf(
        { ...fail, expectedFailureReason: 'why', output: createOutput('a') },
        { ...pass, output: createOutput('b') }
      )
    ).toBe('listed');
  });

  it('names how two serializations of one tree differ', () => {
    expect(serializationDifferences('<a b="1" c="2"/>', '<a c="2" b="1"/>')).toBe(
      'the order of attributes or declarations'
    );
    expect(serializationDifferences('<a>\n  <b/>\n</a>', '<a><b/></a>')).toBe('indentation');
    expect(serializationDifferences('<a/>', '<b/>')).toBeUndefined();
  });

  it('tells a difference in prefixes from a difference in content', () => {
    const names = ['exemplar', 'Saxon-HE'] as const;
    const prefixed = xmlDifference(createOutput('<p:a xmlns:p="urn:x"/>'), createOutput('<a xmlns="urn:x"/>'), names);
    expect(prefixed).toMatch(/^The same tree but for namespace prefixes/);
    expect(xmlDifference(createOutput('<a>1</a>'), createOutput('<a>2</a>'), names)).toMatch(/^Different results/);
  });

  it('truncates long texts so that they stay comparable', () => {
    const long = 'x'.repeat(10_000);
    expect(capped(long)).toBe(capped(long));
    expect(capped(long)).not.toBe(capped(`${long}y`));
    expect(capped('short')).toBe('short');
  });
});

describe('writing the report', () => {
  it('scores passes, failures and unsupported tests, and no others', () => {
    const marks = ['pass', 'pass', 'fail', 'unsupported', 'not-applicable', 'not-run', 'disputed'] as const;
    const counted = tally(marks.map((mark) => ({ category: '', group: '', name: '', mark })));
    expect(counted).toEqual({ pass: 2, fail: 1, unsupported: 1 });
    expect(score(counted)).toBe('50.0% ✅ · 25.0% ❌ · 25.0% ⚪');
    expect(counts(counted)).toBe('2 ✅ · 1 ❌ · 1 ⚪');
    expect(score({ pass: 5, fail: 0, unsupported: 0 })).toBe('100% ✅');
    expect(score({ pass: 9999, fail: 1, unsupported: 0 })).toBe('99.9% ✅ · 0.1% ❌');
    expect(score({ pass: 99_999, fail: 1, unsupported: 0 })).toBe('99.9% ✅ · 0.1% ❌');
    expect(score({ pass: 0, fail: 0, unsupported: 0 })).toBe('–');
  });

  it('counts a failure as unsupported only when the test needs what the processor does not claim', () => {
    const failed = { category: '', group: '', name: '', mark: 'fail' } as const;
    expect(classified(failed, []).mark).toBe('fail');
    expect(classified(failed, ['needs streaming'])).toMatchObject({ mark: 'unsupported', needs: 'needs streaming' });
    expect(classified({ ...failed, mark: 'pass' }, ['needs streaming']).mark).toBe('pass');
  });

  it("shows a failure's label in its cell, and counts it like any other failure", () => {
    const record = { category: '', group: '', name: '' };
    const failed = { ...record, mark: 'fail', label: 'Timed out' } as const;
    const unsupported = classified(failed, ['needs streaming']);
    expect([failed, unsupported].map((each) => markCell(each))).toEqual(['❌ Timed out', '⚪ Timed out']);
    expect(markCell({ ...record, mark: 'fail' })).toBe('❌');
    expect(markCell({ ...record, mark: 'fail', label: 'Wrong error' })).toBe('❌ Wrong error');
    expect(tally([failed, unsupported])).toEqual({ pass: 0, fail: 1, unsupported: 1 });
  });

  it('escapes text for a table cell, and makes an anchor from a heading', () => {
    expect(escapeCell('<a|b>\n*c*')).toBe('&#60;a&#124;b&#62; &#42;c&#42;');
    expect(anchor('eduni xml-1.1')).toBe('#eduni-xml-11');
  });
});
