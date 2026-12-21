import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import type { TestRecord } from './records.ts';

/** The script that collects one processor's results for one technology. */
const COLLECT_SCRIPT = fileURLToPath(new URL('collect.ts', import.meta.url));

/** Collects a processor's results in a process of its own, so that no two processors share globals. */
export async function collectInChild(technology: string, processor: string): Promise<void> {
  const [code] = await once(fork(COLLECT_SCRIPT, [technology, processor]), 'exit');
  if (code !== 0) throw new Error(`Collecting ${technology} with ${processor} exited with ${code}`);
}

/** A processor's records counted by mark, as a line of the run's output. */
export function formatCounts(title: string, version: string, records: readonly TestRecord[]): string {
  const count = (mark: string): number => records.filter((record) => record.mark === mark).length;
  return `${title} ${version}: ${count('pass')} pass, ${count('fail')} fail, ${count('unsupported')} unsupported, ${count('not-run')} not run, ${count('not-applicable')} ruled out, ${count('disputed')} disputed`;
}
