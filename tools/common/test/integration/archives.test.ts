import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readTar, readZip } from '../../src/archives.ts';

/** A file name longer than a tar header's name field, and a path as long that splits into a prefix and a name. */
const LONG_NAME = `${'x'.repeat(120)}.xml`;
const LONG_PATH = `${'deep/'.repeat(22)}a.xml`;

/** What GNU's and BSD's `tar` call the format with GNU's long names. */
const GNU_FORMAT = process.platform === 'darwin' ? 'gnutar' : 'gnu';

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), 'archives-test-'));
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

/** Writes a file, packs its folder `top` with a command that writes to `packed`, and returns the archive. */
function pack(file: string, text: string, command: string, ...args: string[]): Uint8Array {
  const target = path.join(directory, 'top', file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, text);
  execFileSync(command, [...args, 'top'], { cwd: directory });
  return readFileSync(path.join(directory, 'packed'));
}

/** The files read from an archive, as their paths and text. */
function texts(entries: ReturnType<typeof readTar>): [string, string][] {
  return Array.from(entries, ({ path: file, data }) => [file, new TextDecoder().decode(data)]);
}

describe('readTar', () => {
  it.each([
    ['regular files, not directories', 'a.xml', ['-cf']],
    ['names split into the ustar prefix', LONG_PATH, ['--format=ustar', '-cf']],
    ['GNU long names', LONG_NAME, [`--format=${GNU_FORMAT}`, '-cf']],
    ['pax path records', LONG_NAME, ['--format=pax', '-cf']],
    ['gzip', 'a.xml', ['-czf']],
    ['bzip2', 'a.xml', ['-cjf']],
  ])('reads %s', (_, file, options) => {
    const archive = pack(file, '<doc/>', 'tar', ...options, 'packed');
    expect(texts(readTar(archive))).toEqual([[`top/${file}`, '<doc/>']]);
  });
});

describe('readZip', () => {
  const text = '<b>deflated</b>'.repeat(20);

  it.each([
    ['stored', '-c0Mf'],
    ['deflated', '-cMf'],
  ])('reads %s files and skips directories', (_, options) => {
    const archive = pack('a.xml', text, 'jar', options, 'packed');
    expect(texts(readZip(archive))).toEqual([['top/a.xml', text]]);
  });

  it('finds the end of central directory record before an archive comment', () => {
    const commented = Buffer.concat([pack('a.xml', text, 'jar', '-cMf', 'packed'), Buffer.from('notes')]);
    // The comment's length is the last field of the end of central directory record.
    commented.writeUInt16LE('notes'.length, commented.length - 'notes'.length - 2);
    expect(texts(readZip(commented))).toEqual([['top/a.xml', text]]);
  });

  it('rejects data that is not a zip archive', () => {
    expect(() => texts(readZip(Buffer.from('not a zip archive at all')))).toThrow(/Command failed/);
  });

  it('rejects a compression method it cannot read', () => {
    const archive = Buffer.from(pack('a.xml', text, 'jar', '-cMf', 'packed'));
    // The method is the last central directory entry's field at offset 10, and 12 is bzip2.
    archive.writeUInt16LE(12, archive.lastIndexOf('PK\u0001\u0002') + 10);
    expect(() => texts(readZip(archive))).toThrow(/compression method/);
  });
});
