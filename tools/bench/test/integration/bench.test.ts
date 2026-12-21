import { readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { SYNTHETIC_PREFIX } from '../../src/datasets.ts';
import { DEFAULT_ROUNDS } from '../../src/harness.ts';
import { main } from '../../src/index.ts';
import { DATA, REPORTS } from '../../src/paths.ts';
import type { BenchReport } from '../../src/report.ts';
import { DEFAULT_WARMUPS } from '../../src/worker.ts';

/** How long a whole run may take: every library in a process of its own, for each round. */
const RUN_TIMEOUT = 300_000;

/** The elements of a generated document small enough to time quickly. */
const ELEMENTS = 2000;

/** The generated dataset, which no bench run reads but these tests. */
const DATASET = `${SYNTHETIC_PREFIX}${ELEMENTS}`;

/** Libraries that read it in different ways: exemplar, the reference, and two SAX parsers. */
const TIMED_LIBRARIES = ['exemplar', 'sax', 'saxes'];

describe('a bench run', () => {
  let report: BenchReport;

  beforeAll(async () => {
    // The tests' own folder, which the project's configuration sets apart from the real reports.
    expect(REPORTS).toContain('.vitest');
    rmSync(REPORTS, { recursive: true, force: true });
    // Built afresh, from the generator, so that the run prepares it as a first run does.
    rmSync(path.join(DATA, DATASET), { recursive: true, force: true });
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await main(['run', '--datasets', DATASET, '--libraries', TIMED_LIBRARIES.join(',')]);
    log.mockRestore();
    report = JSON.parse(readFileSync(path.join(REPORTS, 'bench.json'), 'utf8')) as BenchReport;
  }, RUN_TIMEOUT);

  it('times each library in rounds, on the documents it reads correctly', () => {
    expect(report.summaries.map(({ library }) => library)).toEqual(TIMED_LIBRARIES);
    for (const summary of report.summaries) {
      expect(summary).toMatchObject({ dataset: DATASET, workload: 'read', documents: 1, errors: 0 });
      expect(summary.rounds).toHaveLength(DEFAULT_ROUNDS);
      expect(summary.fair).toMatchObject({ eligibleDocuments: 1, documents: 1 });
      expect(summary.bestMs).toBeLessThanOrEqual(summary.medianMs);
    }
  });

  it('checks every library’s output against exemplar’s before timing it', () => {
    expect(report.differences[DATASET]?.map(({ library, wrong }) => [library, wrong])).toEqual(
      TIMED_LIBRARIES.map((library) => [library, 0])
    );
  });

  it('describes the dataset, the runtime and the warm-up passes', () => {
    expect(report.datasets).toEqual([expect.objectContaining({ name: DATASET, documents: 1, leftOut: 0 })]);
    expect(report.runtime).toMatch(/^Node/);
    expect(report.warmups).toBe(DEFAULT_WARMUPS);
  });

  it('writes the report’s pages and their charts', () => {
    const pages = readdirSync(REPORTS).filter((file) => file.endsWith('.md'));
    expect(pages.length).toBeGreaterThan(3);
    expect(readFileSync(path.join(REPORTS, 'datasets.md'), 'utf8')).toContain('Synthetic, 2 K elements');
    expect(readdirSync(path.join(REPORTS, 'charts')).some((file) => file.endsWith('.svg'))).toBe(true);
  });

  it('refuses a number of warm-up passes that is not a whole number, and an unknown command', async () => {
    await expect(main(['run', '--warmups', '1.5'])).rejects.toThrow('--warmups takes a whole number from 0, not 1.5');
    await expect(main(['time'])).rejects.toThrow('Unknown command time');
  });

  it('fetches a dataset kept in version control and reports its documents', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await main(['fetch', 'dtd']);
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/^dtd: 20 documents in .*, 0 left out$/));
    log.mockRestore();
  });
});
