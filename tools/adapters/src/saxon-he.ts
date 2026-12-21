import { javaArguments, javaExecutable, javaVersion, runCommand, saxonVersion } from '@exemplarjs/test-common';
import {
  type Adapter,
  type Input,
  type PassTimes,
  type Workload,
  XPATH_WORKLOADS,
  XSLT_WORKLOADS,
  unsupported,
} from './adapter.ts';
import { canonicalOfExemplar } from './exemplar-canonical.ts';
import { STYLESHEET_COMPILES, stylesheetOf } from './exemplar-xslt.ts';
import { AXIS_QUERIES, queriesFor } from './xpath-queries.ts';
import { QUERY_COMPILES } from './xpath-workload.ts';

/** Room in the JVM for the largest datasets' trees, starting from the same 1 GB heap as the Node workers. */
const JVM_OPTIONS = ['-Xms1g', '-Xmx8g'];

/** The result type of the `xpath` and `compile` workloads' queries: their items, which are counted. */
const NODES_RESULT_TYPE = 'nodes';

/** The queries a workload runs over the inputs, each with its result type, after their number, as `bench.SaxonHeXPath` reads them. */
function queryLines(workload: Workload, first: Input): string[] {
  const queries =
    workload === 'axes'
      ? AXIS_QUERIES.map(([, query, resultType = NODES_RESULT_TYPE]) => `${resultType}\t${query}`)
      : queriesFor(first.path).map((query) => `${NODES_RESULT_TYPE}\t${query}`);
  return [`${queries.length}`, ...queries];
}

/** The Java class that times a workload, its arguments, and the lines it reads before the documents' paths. */
function jvmCommand(
  workload: Workload,
  first: Input,
  warmups: string
): [main: string, args: string[], lines?: string[]] {
  if (workload === 'xdm') return ['bench.SaxonHeXdm', [warmups]];
  if (XPATH_WORKLOADS.has(workload))
    return ['bench.SaxonHeXPath', [workload, warmups, `${QUERY_COMPILES}`], queryLines(workload, first)];
  const catalog = first.catalog === undefined ? [] : [first.catalog];
  return ['bench.SaxonHeXslt', [workload, stylesheetOf(first), warmups, `${STYLESHEET_COMPILES}`, ...catalog]];
}

/** Runs the workload's Java class once over the inputs, with `warmups` untimed passes, and reads the timed pass it prints. */
async function timeInJvm(workload: Workload, inputs: readonly Input[], warmups: number): Promise<PassTimes> {
  const [first] = inputs;
  if (first === undefined) return { ms: [], failed: [], counts: [], heapUsed: 0 };
  const [main, args, lines = []] = jvmCommand(workload, first, `${warmups}`);
  const stdin = [...lines, ...inputs.map(({ path }) => path)].join('\n');
  return JSON.parse(
    await runCommand(javaExecutable(), [...javaArguments(main, JVM_OPTIONS), ...args], stdin)
  ) as PassTimes;
}

/**
 * Saxon-HE, Saxonica's Java XSLT and XPath processor, on the XDM tree, XPath and XSLT workloads only: timed inside its own
 * JVM after as many warm-up passes as the workers run, as a reference rather than a library in Node. It reads
 * documents with the JDK's parser, and is judged by exemplar's output check, as the datasets keep only documents that
 * parser reads as exemplar does.
 */
export const saxonHeAdapter: Adapter = {
  name: 'saxon-he',
  get version() {
    return saxonVersion();
  },
  workloads: ['xdm', ...XPATH_WORKLOADS, ...XSLT_WORKLOADS],
  parsesAs: 'exemplar',
  parse: canonicalOfExemplar,
  run(workload: Workload) {
    throw unsupported(`saxon-he in Node, on Java ${javaVersion()}`, workload);
  },
  timeAll: timeInJvm,
};
