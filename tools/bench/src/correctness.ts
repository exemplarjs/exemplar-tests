import { readFileSync } from 'node:fs';
import path from 'node:path';
import { type Adapter, exemplarAdapter } from '@exemplarjs/adapters';
import { sha256, sum } from '@exemplarjs/test-common';
import { canonicalOutput, differenceDetail } from './canonical-output.ts';
import type { Dataset } from './datasets.ts';
import { countEvents, runScript } from './harness.ts';

/** How one library's output compared with the reference on a dataset's documents that the reference accepts. */
export interface Difference {
  readonly library: string;
  /** The documents the reference accepts, and so the ones every library is judged on. */
  readonly documents: number;
  /** Of those, the documents the library accepts with other output. */
  readonly wrong: number;
  readonly first?: { readonly document: string; readonly detail: string } | undefined;
}

/** What the output check found: which documents the reference accepts, which each library reads correctly, by index in the dataset, and where each first differs. */
export interface Correctness {
  readonly accepted: readonly boolean[];
  readonly correct: ReadonlyMap<string, readonly boolean[]>;
  readonly differences: readonly Difference[];
  /** The events in all the documents, as `countEvents` counts them. */
  readonly events: number;
}

/** One library's output against exemplar's digests: which documents it reads correctly, by index, and how many it misreads. */
export interface LibraryCheck {
  readonly correct: readonly boolean[];
  /** Documents the library accepts with other output than the reference's. */
  readonly wrong: number;
  /** The first document it rejects or misreads, by index, with its output when it accepted it. */
  readonly first?: { readonly index: number; readonly actual?: string | undefined } | undefined;
}

/** A digest of exemplar's output for each document, by index, or null where exemplar rejects it. */
export type ReferenceDigests = readonly (string | null)[];

/** Compares one library's canonical output with exemplar's digests; `check.ts` runs it in the library's own process, without exemplar. */
export async function checkLibrary(
  adapter: Adapter,
  dataset: Dataset,
  references: ReferenceDigests
): Promise<LibraryCheck> {
  const correct: boolean[] = [];
  let wrong = 0;
  let first: LibraryCheck['first'];
  for (const [index, file] of dataset.documents.entries()) {
    const reference = references[index] ?? null;
    // A document the reference rejects judges no library.
    if (reference === null) {
      correct[index] = false;
      continue;
    }
    // eslint-disable-next-line no-await-in-loop -- one document at a time, keeping one output in memory
    const actual = await canonicalOutput(adapter, file, dataset);
    correct[index] = actual !== undefined && sha256(actual) === reference;
    if (correct[index]) continue;
    if (actual !== undefined) wrong++;
    first ??= { index, actual };
  }
  return { correct, wrong, first };
}

/** Where a library first parts from the reference, described against exemplar's output, made again here. */
async function firstDifference(
  dataset: Dataset,
  first: NonNullable<LibraryCheck['first']>
): Promise<Difference['first']> {
  const file = dataset.documents[first.index] as string;
  const document = path.relative(dataset.directory, file);
  if (first.actual === undefined) return { document, detail: 'rejected' };
  const expected = (await canonicalOutput(exemplarAdapter, file, dataset)) ?? '';
  return { document, detail: differenceDetail(first.actual, expected) };
}

/** The digests of exemplar's output for a dataset's documents, which every other library is checked against. */
export async function referencesOf(dataset: Dataset): Promise<ReferenceDigests> {
  const references: (string | null)[] = [];
  for (const file of dataset.documents) {
    // eslint-disable-next-line no-await-in-loop -- one document at a time, keeping one output in memory
    const reference = await canonicalOutput(exemplarAdapter, file, dataset);
    references.push(reference === undefined ? null : sha256(reference));
  }
  return references;
}

/** Checks each library's output against exemplar's before anything is timed, each other library in a process of its own. */
export async function checkLibraries(libraries: readonly string[], dataset: Dataset): Promise<Correctness> {
  const references = await referencesOf(dataset);
  const events = sum(dataset.documents.map((file) => countEvents(readFileSync(file))));
  const accepted = references.map((reference) => reference !== null);
  const documents = accepted.filter(Boolean).length;
  const differences: Difference[] = [];
  const correct = new Map<string, readonly boolean[]>();
  for (const name of libraries) {
    // exemplar is the reference, so it reads correctly whatever it accepts.
    let check: LibraryCheck = { correct: accepted, wrong: 0 };
    if (name !== exemplarAdapter.name) {
      // eslint-disable-next-line no-await-in-loop -- one library's child process at a time
      check = await runScript('check.ts', [name, dataset.name], JSON.stringify(references));
    }
    // eslint-disable-next-line no-await-in-loop -- one library at a time
    const first = check.first && (await firstDifference(dataset, check.first));
    differences.push({ library: name, documents, wrong: check.wrong, first });
    correct.set(name, check.correct);
  }
  return { accepted, correct, differences, events };
}
