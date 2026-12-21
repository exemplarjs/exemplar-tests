import { createReadStream } from 'node:fs';
import { FILE_CHUNK_BYTES } from './adapter.ts';
import { chunkDecoder, detectedEncoding } from './decode.ts';

/** A file's bytes as Node streams them, in 64 KB chunks: what every library's `stream` workload reads. */
export function fileStream(path: string): AsyncIterable<Uint8Array> {
  return createReadStream(path, { highWaterMark: FILE_CHUNK_BYTES });
}

/** A file's text as it streams, decoded by the encoding its first chunk's BOM or declaration names, else UTF-8. */
export async function* fileText(path: string): AsyncGenerator<string> {
  let decode: ((chunk?: Uint8Array) => string) | undefined;
  for await (const chunk of fileStream(path)) {
    decode ??= chunkDecoder(detectedEncoding(chunk));
    yield decode(chunk);
  }
  const rest = decode?.() ?? '';
  if (rest !== '') yield rest;
}

/** A file's bytes as they stream, with the encoding its first chunk names, for a reader told its encoding up front. */
export async function encodedFileStream(
  path: string
): Promise<{ readonly chunks: AsyncIterable<Uint8Array>; readonly encoding: string | undefined }> {
  const iterator = fileStream(path)[Symbol.asyncIterator]();
  const first = await iterator.next();
  async function* chunks(): AsyncGenerator<Uint8Array> {
    if (first.done === true) return;
    yield first.value;
    // eslint-disable-next-line no-await-in-loop -- chunks arrive in order, each after the one before
    for (let next = await iterator.next(); next.done !== true; next = await iterator.next()) yield next.value;
  }
  return { chunks: chunks(), encoding: first.done === true ? undefined : detectedEncoding(first.value) };
}
