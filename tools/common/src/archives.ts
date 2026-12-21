import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { filesBelow } from './files.ts';
import { javaExecutable } from './java.ts';

/** One regular file from an archive. */
interface ArchiveEntry {
  readonly path: string;
  readonly data: Uint8Array;
}

/**
 * Reads the regular files of an archive, which `tool` unpacks into a temporary folder. Neither `tar` nor `jar` writes
 * outside the folder it runs in, whatever paths the archive holds.
 */
function* unpacked(archive: Uint8Array, tool: string): Generator<ArchiveEntry> {
  using tempDirectory = mkdtempDisposableSync(path.join(tmpdir(), 'archive-'));
  const archiveFile = path.join(tempDirectory.path, 'packed');
  const extractDirectory = path.join(tempDirectory.path, 'files');
  writeFileSync(archiveFile, archive);
  mkdirSync(extractDirectory);
  execFileSync(tool, ['xf', archiveFile], { cwd: extractDirectory, stdio: 'pipe' });
  for (const file of filesBelow(extractDirectory))
    yield { path: file, data: readFileSync(path.join(extractDirectory, file)) };
}

/** Reads the regular files of a tar archive, which may be compressed with gzip or bzip2. */
export function readTar(archive: Uint8Array): Iterable<ArchiveEntry> {
  return unpacked(archive, '/usr/bin/tar');
}

/** Reads the regular files of a zip archive with the JDK's `jar`. */
export function readZip(archive: Uint8Array): Iterable<ArchiveEntry> {
  const jdk = path.dirname(javaExecutable());
  return unpacked(archive, path.join(jdk, 'jar'));
}
