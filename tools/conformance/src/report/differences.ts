import { readKnownDifferences } from '../ratchet.ts';
import type { Output, ProcessorResults, TestRecord } from '../records.ts';
import type { Technology } from '../technologies.ts';

/** exemplar's key among the processors. */
export const EXEMPLAR = 'exemplar';

/**
 * Why a difference between exemplar and the Java reference needs no fix in exemplar, as the report explains each
 * status. Anything in `triage`, which comes first, is left to look into, and fails the run.
 */
export const STATUS_MEANINGS = {
  triage: 'exemplar does not pass, and the difference is not listed: to look into',
  known: 'listed in `known-differences.json` with its reason',
  listed: 'exemplar fails the test as `expected-failures.json` lists',
  unsupported: 'the test needs a feature exemplar does not claim',
  suite: "the suite requires exemplar's result, and the reference does not pass",
  allowed: 'both pass: the suite allows either result',
} as const;

/** The status of a difference between exemplar and the Java reference. */
type DifferenceStatus = keyof typeof STATUS_MEANINGS;

/** Processors that gave the same output for a test. */
interface OutputGroup {
  readonly processors: readonly ProcessorResults[];
  readonly output: Output;
}

/** How the processors' outputs for one test differ. */
export interface Difference {
  readonly groups: readonly OutputGroup[];
  readonly explanation: string;
  /** Set when exemplar and the Java reference are among those that differ. */
  readonly status?: DifferenceStatus | undefined;
  readonly reason?: string | undefined;
}

/** One test with every processor's result for it. */
export interface Row {
  readonly category: string;
  readonly group: string;
  readonly name: string;
  /** Each processor's record, by processor key; absent for a processor that did not report the test. */
  readonly cells: ReadonlyMap<string, TestRecord>;
  readonly difference?: Difference | undefined;
}

/** Whether two outputs are the same: their verdicts, and their texts where both have one. */
export function isSameOutput(left: Output, right: Output): boolean {
  return (
    left.verdict === right.verdict && (left.text === undefined || right.text === undefined || left.text === right.text)
  );
}

/** The processors that gave an output, grouped by output, in column order. */
function groupsOf(cells: ReadonlyMap<string, TestRecord>, processors: readonly ProcessorResults[]): OutputGroup[] {
  const groups: { processors: ProcessorResults[]; output: Output }[] = [];
  for (const each of processors) {
    const output = cells.get(each.processor)?.output;
    if (output === undefined) continue;
    const group = groups.find((existing) => isSameOutput(existing.output, output));
    if (group === undefined) groups.push({ processors: [each], output });
    else group.processors.push(each);
  }
  return groups;
}

/** A verdict with what the processor said of it. */
function verdictOf(output: Output): string {
  return output.message === undefined ? output.verdict : `${output.verdict} (${output.message})`;
}

/** Why two groups' outputs differ: their verdicts, or what the technology makes of their texts. */
function explain(technology: Technology, left: OutputGroup, right: OutputGroup): string {
  const [first = '', second = ''] = [left, right].map((group) => group.processors[0]?.title);
  if (left.output.verdict !== right.output.verdict)
    return `${first}: ${verdictOf(left.output)}. ${second}: ${verdictOf(right.output)}.`;
  return technology.explain(left.output, right.output, [first, second]);
}

/** The status of a difference between exemplar and the reference. */
function statusOf(
  exemplarRecord: TestRecord,
  referenceRecord: TestRecord,
  knownReason: string | undefined,
  comparedOnly = false
): [DifferenceStatus, string?] {
  if (exemplarRecord.expectedFailureReason !== undefined) return ['listed', exemplarRecord.expectedFailureReason];
  if (knownReason !== undefined) return ['known', knownReason];
  if (exemplarRecord.mark === 'unsupported') return ['unsupported', exemplarRecord.needs ?? ''];
  if (exemplarRecord.mark !== 'pass' || comparedOnly) return ['triage'];
  return [referenceRecord.mark === 'pass' ? 'allowed' : 'suite'];
}

/** The difference among a test's outputs, if the processors gave more than one; `knownReason` is the reason it is listed with. */
function differenceOf(
  technology: Technology,
  cells: ReadonlyMap<string, TestRecord>,
  processors: readonly ProcessorResults[],
  knownReason: string | undefined
): Difference | undefined {
  const groups = groupsOf(cells, processors);
  const [first, second] = groups;
  if (first === undefined || second === undefined) return undefined;
  const compared = [EXEMPLAR, technology.reference];
  const [exemplarGroup, referenceGroup] = compared.map((key) =>
    groups.find((group) => group.processors.some((each) => each.processor === key))
  );
  // exemplar against the reference when those two differ, else the first two outputs.
  if (exemplarGroup === undefined || referenceGroup === undefined || exemplarGroup === referenceGroup)
    return { groups, explanation: explain(technology, first, second) };
  const records = compared.map((key) => cells.get(key)) as [TestRecord, TestRecord];
  const [status, reason] = statusOf(...records, knownReason, technology.comparedOnly);
  return { groups, explanation: explain(technology, exemplarGroup, referenceGroup), status, reason };
}

/** Every test of a technology with each processor's result, in the order the first processor reports them. */
export function tabulate(technology: Technology, results: readonly ProcessorResults[]): Row[] {
  const knownDifferences = readKnownDifferences();
  const cells = results.flatMap(({ processor, records }) => records.map((record) => [processor, record] as const));
  const tests = Map.groupBy(cells, ([, { category, group, name }]) => `${category}\n${group}\n${name}`);
  return [...tests.values()].map((entries) => {
    const [[, { category, group, name }]] = entries as [(typeof entries)[number]];
    const row = { category, group, name, cells: new Map(entries) };
    const knownReason = knownDifferences[`${technology.reference}/${technology.id}/${technology.keyOf(row)}`];
    return { ...row, difference: differenceOf(technology, row.cells, results, knownReason) };
  });
}
