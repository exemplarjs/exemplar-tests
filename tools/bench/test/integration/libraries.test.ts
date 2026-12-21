import { beforeAll, describe, expect, it } from 'vitest';
import { TREE_WORKLOADS, type Workload } from '@exemplarjs/adapters';
import { type ReferenceDigests, checkLibrary, referencesOf } from '../../src/correctness.ts';
import { type Dataset, ensureDataset } from '../../src/datasets.ts';
import { COUNTED_WORKLOADS } from '../../src/harness.ts';
import { LIBRARIES, getAdapter } from '../../src/libraries.ts';
import { measureLibrary } from '../../src/worker.ts';

/** How long a test may take that times libraries, some of which start a Java process. */
const TIMEOUT = 60_000;

/** How many of a dataset's documents the tests read, enough to tell libraries apart and few enough to be quick. */
const DOCUMENTS = 3;

/** The dataset the workloads read: documentation, which every workload but those for DTDs and XMark's queries runs. */
const DATASET = 'openstack-manuals';

/** The first documents of a dataset. */
async function firstDocuments(name: string): Promise<Dataset> {
  const whole = await ensureDataset(name);
  return { ...whole, documents: whole.documents.slice(0, DOCUMENTS) };
}

/** Each library but exemplar that has one of some workloads, with the workload. */
function librariesFor(workloads: ReadonlySet<Workload>, datasetWorkloads: readonly Workload[]): [string, Workload][] {
  return Object.entries(LIBRARIES)
    .filter(([name]) => name !== 'exemplar')
    .flatMap(([name, adapter]) =>
      adapter.workloads
        .filter((workload) => workloads.has(workload) && datasetWorkloads.includes(workload))
        .map((workload): [string, Workload] => [name, workload])
    );
}

describe('the libraries the bench times, on the first documents of a dataset', async () => {
  const { workloads = [] } = await ensureDataset(DATASET);
  let dataset: Dataset;

  beforeAll(async () => {
    // Memory is measured after collecting garbage, as in the bench's workers.
    expect(globalThis.gc).toBeDefined();
    dataset = await firstDocuments(DATASET);
  });

  it.each(librariesFor(COUNTED_WORKLOADS, workloads))(
    '%s counts the same as exemplar in the %s workload, without errors',
    async (name, workload) => {
      const [measured, exemplar] = [
        await measureLibrary(name, workload, dataset, 0),
        await measureLibrary('exemplar', workload, dataset, 0),
      ];
      expect(measured.errors).toBe(0);
      expect(measured.perDocument.map(({ count }) => count)).toEqual(exemplar.perDocument.map(({ count }) => count));
    },
    TIMEOUT
  );

  it.each(librariesFor(TREE_WORKLOADS, workloads))(
    '%s, in the %s workload, builds a tree for each document and reports the memory the trees retain',
    async (name, workload) => {
      const { retained } = await measureLibrary(name, workload, dataset, 1);
      expect(retained).toBeGreaterThan(0);
    },
    TIMEOUT
  );
});

/**
 * Which of a dataset's first documents each library reads as exemplar does, `y` or `n` for each: the report times a
 * library on those alone. The DTD dataset needs external DTDs read, which most libraries do not.
 */
const CORRECT: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  [DATASET]: { 'fast-xml-parser': 'nyy', txml: 'nny', sax: 'yyy', 'saxon-js-2': 'yyy', libxmljs4: 'yyy' },
  dtd: { libxmljs4: 'yyy', 'saxon-he': 'yyy', sax: 'nnn', saxen: 'nnn', 'stax-xml': 'nnn' },
};

describe('the output check before a library is timed', () => {
  const checked = new Map<string, { dataset: Dataset; references: ReferenceDigests }>();

  beforeAll(async () => {
    for (const datasetName of Object.keys(CORRECT)) {
      // eslint-disable-next-line no-await-in-loop -- exemplar's output, one dataset at a time
      const dataset = await firstDocuments(datasetName);
      // eslint-disable-next-line no-await-in-loop -- as above
      checked.set(datasetName, { dataset, references: await referencesOf(dataset) });
    }
  }, TIMEOUT);

  const cases = Object.entries(CORRECT).flatMap(([datasetName, libraries]) =>
    Object.entries(libraries).map(([libraryName, expected]): [string, string, string] => [
      datasetName,
      libraryName,
      expected,
    ])
  );

  it.each(cases)(
    'on %s, finds which of the first documents %s reads as exemplar does (%s), and the first it misreads',
    async (datasetName, libraryName, expected) => {
      const { dataset, references } = checked.get(datasetName) as { dataset: Dataset; references: ReferenceDigests };
      const check = await checkLibrary(getAdapter(libraryName), dataset, references);
      expect(check.correct.map((correct) => (correct ? 'y' : 'n')).join('')).toBe(expected);
      // The first document it misreads is the one the report describes.
      expect(check.first?.index).toBe(expected.includes('n') ? expected.indexOf('n') : undefined);
    },
    TIMEOUT
  );
});
