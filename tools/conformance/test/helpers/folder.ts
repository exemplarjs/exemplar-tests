/** Temporary folders for tests that read files. */
import { mkdtempDisposableSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** Writes files to a temporary folder, which goes when it is disposed of. */
export function createTempFolder(files: Readonly<Record<string, string>>) {
  const folder = mkdtempDisposableSync(path.join(tmpdir(), 'conformance-'));
  for (const [name, text] of Object.entries(files)) writeFileSync(path.join(folder.path, name), text);
  return folder;
}
