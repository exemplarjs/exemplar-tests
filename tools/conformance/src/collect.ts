/** Runs one technology's suite with one processor and writes its results: `node src/collect.ts <technology> <processor>`. */
import { parseArgs } from 'node:util';
import { formatCounts } from './processes.ts';
import { titleAndVersion } from './processor.ts';
import { withDisputedTests } from './ratchet.ts';
import { type ProcessorResults, type TestRecord, writeResultsFile } from './records.ts';
import { collectSuite, suiteOf } from './suite.ts';
import { technologyOf } from './technologies.ts';

/** Writes a processor's records for a technology, under the processor's title and version, and returns them. */
export function writeProcessorResults(
  technology: string,
  processor: string,
  records: readonly TestRecord[]
): ProcessorResults {
  const results = { technology, processor, ...titleAndVersion(processor), records };
  writeResultsFile(results);
  return results;
}

if (import.meta.main) {
  const [id = '', processor = ''] = parseArgs({ allowPositionals: true }).positionals;
  const technology = technologyOf(id);
  const suite = await suiteOf(technology.id);
  const { title, version, records } = writeProcessorResults(id, processor, await collectSuite(suite, processor));
  console.log(formatCounts(title, version, withDisputedTests(technology, records)));
}
