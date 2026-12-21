/**
 * Runs the W3C suites and checks exemplar's results:
 *
 *   node src/cli.ts [technology…] [--all | --processors a,b] [--reuse] [--report]
 *
 * With no options it runs every suite but the comparisons, with exemplar and each technology's Java reference, holds
 * exemplar to `expected-failures.json` and explains every difference from the reference; anything else fails the run.
 * The tests `disputed-tests.json` lists count for no processor. `--all` runs every processor, `--processors` the ones
 * named, exemplar bringing its asynchronous evaluator too, `--reuse` the results kept from the last runs, and
 * `--report` writes the pages to reports/conformance.
 */
import { parseArgs } from 'node:util';
import { commandArguments } from '@exemplarjs/test-common';
import { collectInChild, formatCounts } from './processes.ts';
import { ratchet, withDisputedTests } from './ratchet.ts';
import { type ProcessorResults, readProcessorResults, shortened } from './records.ts';
import { tabulate } from './report/differences.ts';
import { PAGES, type SuiteTable, writePages } from './report/pages.ts';
import { TECHNOLOGIES, type Technology, processorsOf, processorsToRun, technologyOf } from './technologies.ts';

/** A technology's kept results, from every processor it has run with, with the lists applied. */
function readTechnologyResults(technology: Technology, problems: string[]): ProcessorResults[] {
  return processorsOf(technology).flatMap((processor) => {
    const written = readProcessorResults(technology.id, processor);
    if (written === undefined) return [];
    const results = { ...written, records: withDisputedTests(technology, written.records) };
    if (!technology.exemplar.includes(processor)) return [results];
    const ratchetResult = ratchet(technology, results.records);
    if (technology.ratcheted) problems.push(...ratchetResult.problems.map((problem) => `${results.title}: ${problem}`));
    return [{ ...results, records: ratchetResult.records }];
  });
}

/** Prints a named technology's counts, differences and problems, and says whether they break the run. */
function breaksRun({ technology, processors, rows }: SuiteTable, problems: readonly string[]): boolean {
  console.log(`\n${technology.title}`);
  for (const results of processors) console.log(`  ${formatCounts(results.title, results.version, results.records)}`);
  const unexplained = rows.filter((row) => row.difference?.status === 'triage');
  console.log(`  ${unexplained.length} differences from the reference to look into`);
  for (const row of unexplained)
    console.log(`    ${row.group}/${row.name}: ${shortened(row.difference?.explanation ?? '')}`);
  for (const problem of problems) console.log(`  ${problem}`);
  return technology.ratcheted && (problems.length > 0 || unexplained.length > 0);
}

/** Runs the command line's arguments, and says whether the suites named hold to their lists. */
export async function main(args: readonly string[]): Promise<boolean> {
  const { positionals, values } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: {
      all: { type: 'boolean' },
      processors: { type: 'string' },
      reuse: { type: 'boolean' },
      report: { type: 'boolean' },
    },
  });
  const named =
    positionals.length > 0
      ? positionals.map((id) => technologyOf(id))
      : TECHNOLOGIES.filter((technology) => !technology.comparedOnly);
  const requested = values.processors?.split(',');
  const unknown =
    requested?.filter((processor) => !named.some((technology) => processorsOf(technology).includes(processor))) ?? [];
  if (unknown.length > 0) throw new Error(`No suite named here runs ${unknown.join(', ')}`);

  if (values.reuse !== true) {
    for (const technology of named) {
      console.log(`\n${technology.title}: ${technology.suite}`);
      const processors = processorsToRun(technology, requested, { all: values.all === true });
      // eslint-disable-next-line no-await-in-loop -- one processor at a time, each with every core
      for (const processor of processors) await collectInChild(technology.id, processor);
    }
  }

  const suites: SuiteTable[] = [];
  let broken = false;
  // Every technology with results goes into the pages; those named are checked.
  for (const technology of TECHNOLOGIES) {
    const problems: string[] = [];
    const processors = readTechnologyResults(technology, problems);
    if (processors.length === 0) continue;
    const suite = { technology, processors, rows: tabulate(technology, processors) };
    suites.push(suite);
    if (named.includes(technology) && breaksRun(suite, problems)) broken = true;
  }
  if (values.report === true) {
    writePages(suites);
    console.log(`\nWrote ${PAGES}`);
  }
  return !broken;
}

if (import.meta.main && !(await main(commandArguments()))) process.exitCode = 1;
