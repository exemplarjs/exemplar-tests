import { existsSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { type MockInstance, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main } from '../../src/cli.ts';
import { writeProcessorResults } from '../../src/collect.ts';
import { REPORTS } from '../../src/paths.ts';
import { ratchet, readDisputedTests } from '../../src/ratchet.ts';
import { type TestRecord, readProcessorResults } from '../../src/records.ts';
import { escapeCell } from '../../src/report/markdown.ts';
import { PAGES } from '../../src/report/pages.ts';
import { technologyOf } from '../../src/technologies.ts';
import { SUITE_TIMEOUT, collectRecords } from '../helpers/records.ts';

/** Collects some tests of a technology with a processor and writes their results, as a run does. */
async function collectAndWriteResults(
  technology: string,
  processor: string,
  names: readonly string[]
): Promise<readonly TestRecord[]> {
  return writeProcessorResults(technology, processor, await collectRecords(technology, processor, names)).records;
}

/** What the command line printed, a line for each call. */
function printed(log: MockInstance<typeof console.log>): string {
  return log.mock.calls.map((call) => call.join(' ')).join('\n');
}

/** Every xml:id test, which the suite holds few enough of to keep whole. */
const XML_ID_TESTS = [
  'normal_001',
  'normal_002',
  'normal_003',
  'undecl_001',
  'declar_001',
  'declar_002',
  'baddcl_001',
  'baddcl_002',
  'dupdup_001',
  'dupdup_002',
  'okchar_001',
  'okchar_002',
  'xref___001',
];

describe('the conformance command line', () => {
  let log: MockInstance<typeof console.log>;

  beforeEach(() => {
    // The tests' own folder, which the project's configuration sets apart from the real results.
    expect(REPORTS).toContain('.vitest');
    rmSync(REPORTS, { recursive: true, force: true });
    log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => log.mockRestore());

  it(
    'collects a suite with only the processors named, writes their results and passes the ratchet',
    async () => {
      expect(await main(['xml-id', '--processors', 'exemplar'])).toBe(true);
      expect(readProcessorResults('xml-id', 'exemplar')?.records).toHaveLength(13);
      expect(readProcessorResults('xml-id', 'exemplar-async')).toBeUndefined();
      expect(printed(log)).toMatch(/exemplar \S+: 12 pass, 0 fail, 1 unsupported/);
    },
    SUITE_TIMEOUT
  );

  it(
    'writes a page for each suite with results, and a page for each category of a suite that is paged',
    async () => {
      await collectAndWriteResults('xml-id', 'exemplar', XML_ID_TESTS);
      await collectAndWriteResults('xml-id', 'jdk', XML_ID_TESTS);
      for (const processor of ['exemplar', 'saxon-he']) {
        // eslint-disable-next-line no-await-in-loop -- one processor at a time, as a run does
        await collectAndWriteResults('xslt30', processor, ['as-0101', 'as-0142', 'static-032']);
      }
      expect(await main(['xml-id', '--reuse', '--report'])).toBe(true);
      expect(printed(log)).toContain(`Wrote ${PAGES}`);
      expect(readFileSync(path.join(PAGES, 'index.md'), 'utf8')).toMatch(/xml:id[\s\S]*XSLT/);
      expect(existsSync(path.join(PAGES, 'xslt30'))).toBe(true);
    },
    SUITE_TIMEOUT
  );

  it(
    'counts a disputed test for no processor, and reports it with the reason it is disputed',
    async () => {
      const records = await collectAndWriteResults('xslt30', 'exemplar', ['as-0101', 'date-018']);
      // Another output for the disputed test, which would be a difference if the two were compared.
      const others = records.map((record) =>
        record.name === 'date-018' ? { ...record, mark: 'pass' as const, output: { verdict: 'other' } } : record
      );
      writeProcessorResults('xslt30', 'saxon-he', others);
      await main(['xslt30', '--reuse', '--report']);
      expect(printed(log).match(/: 1 pass, 0 fail, 0 unsupported, 0 not run, 0 ruled out, 1 disputed/g)).toHaveLength(
        2
      );
      expect(printed(log)).not.toContain('date-018');
      const reason = escapeCell(readDisputedTests()['xslt30/date-018'] as string);
      const suitePage = readFileSync(path.join(PAGES, 'xslt30.md'), 'utf8');
      expect(suitePage).toContain('Both gave an output for 1 tests: 1 identical');
      expect(suitePage).toMatch(new RegExp(`## Disputed tests[^#]*date-018[^#]*${RegExp.escape(reason)}`));
      const categoryPage = readFileSync(path.join(PAGES, 'xslt30', 'type.md'), 'utf8');
      expect(categoryPage).toMatch(new RegExp(`date-018 *\\| ⚠️ *\\| ⚠️ *\\| .*${RegExp.escape(reason)}`));
      expect(categoryPage).toContain('0 tests, all outputs identical, and 1 disputed.');
    },
    SUITE_TIMEOUT
  );

  it('reports a disputed test that is also listed as an expected failure', () => {
    const record = { category: 'level3/core', group: 'level3', name: 'wellformed01', mark: 'disputed' } as const;
    const failures = { 'dom/level3/core/wellformed01': 'a reason' };
    expect(ratchet(technologyOf('dom'), [record], failures).problems).toContain(
      'dom/level3/core/wellformed01 is listed, but is disputed'
    );
  });

  it(
    'fails the run for a disputed test the results do not hold',
    async () => {
      await collectAndWriteResults('xslt30', 'exemplar', ['as-0101']);
      expect(await main(['xslt30', '--reuse'])).toBe(false);
      expect(printed(log)).toContain('xslt30/date-018 is disputed, but is not in the suite');
    },
    SUITE_TIMEOUT
  );

  it(
    'fails the run for a failure that is not listed',
    async () => {
      const records = await collectRecords('xml-id', 'exemplar', XML_ID_TESTS);
      writeProcessorResults('xml-id', 'exemplar', [
        { ...(records[0] as TestRecord), mark: 'fail', reason: 'a new failure' },
        ...records.slice(1),
      ]);
      expect(await main(['xml-id', '--reuse'])).toBe(false);
      expect(printed(log)).toMatch(/xml-id\/\S+ fails, and is not listed: a new failure/);
    },
    SUITE_TIMEOUT
  );

  it('reports a listed test that passes, and a listed test the results do not hold', () => {
    const record = { category: 'level3/core', group: 'level3', name: 'attrname', mark: 'pass' } as const;
    const failures = { 'dom/level3/core/attrname': 'a reason', 'dom/level3/core/missing': 'a reason' };
    const { problems } = ratchet(technologyOf('dom'), [record], failures);
    expect(problems).toContain('dom/level3/core/attrname is listed, but is passed');
    expect(problems).toContain('dom/level3/core/missing is listed, but is not in the suite');
  });

  it('gives a listed failure its reason, and reports no problem with it', () => {
    const record = { category: 'level3/core', group: 'level3', name: 'attrname', mark: 'fail' } as const;
    const { records, problems } = ratchet(technologyOf('dom'), [record], { 'dom/level3/core/attrname': 'a reason' });
    expect(records).toEqual([{ ...record, expectedFailureReason: 'a reason' }]);
    expect(problems.filter((problem) => problem.includes('attrname'))).toEqual([]);
  });

  it(
    'fails the run for a difference from the reference that is left to triage',
    async () => {
      await collectAndWriteResults('c14n', 'exemplar', ['valid-sa-001']);
      const [first, ...rest] = await collectRecords('c14n', 'libxml2', ['valid-sa-001']);
      writeProcessorResults('c14n', 'libxml2', [
        { ...(first as TestRecord), output: { verdict: 'accepted', text: '<doc/>' } },
        ...rest,
      ]);
      expect(await main(['c14n', '--reuse'])).toBe(false);
      expect(printed(log)).toMatch(/1 differences from the reference to look into\n\s+\S+\/valid-sa-001: /);
    },
    SUITE_TIMEOUT
  );

  it('rejects a processor that none of the named suites runs', async () => {
    await expect(main(['xml-id', '--processors', 'saxon-js-2'])).rejects.toThrow('No suite named here runs saxon-js-2');
  });
});
