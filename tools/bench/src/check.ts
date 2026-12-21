/** Checks one library's output against exemplar's digests on a dataset, in a process of its own, and prints the result as JSON. */
import { readFileSync } from 'node:fs';
import { commandArguments } from '@exemplarjs/test-common';
import { answer } from './answer.ts';
import { type ReferenceDigests, checkLibrary } from './correctness.ts';
import { ensureDataset } from './datasets.ts';
import { getAdapter } from './libraries.ts';

const [libraryName = '', datasetName = ''] = commandArguments();
// exemplar's digests arrive on stdin, as a large dataset's would not fit on a command line.
const references = JSON.parse(readFileSync(0, 'utf8')) as ReferenceDigests;
await answer(async () => checkLibrary(getAdapter(libraryName), await ensureDataset(datasetName), references));
