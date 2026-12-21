import { packageVersion } from '@exemplarjs/test-common';

/** The bytes of a UTF-16 byte order mark, in big-endian order. */
const BOM_HIGH = 0xfe;
const BOM_LOW = 0xff;

/** How far into a document its XML declaration is looked for. */
const DECLARATION_BYTES = 256;

/**
 * Decodes a document for a library that takes strings, as an application would: by the encoding given, else by its
 * BOM or declaration, else strictly as UTF-8; ISO-8859-1 as registered.
 */
export function decode(bytes: Uint8Array, encoding = detectedEncoding(bytes)): string {
  if (isLatin1(encoding)) return decodeLatin1(bytes);
  return new TextDecoder(encoding ?? 'utf-8', { fatal: true }).decode(bytes);
}

/** Decodes a document's chunks one by one as `decode` decodes it whole; called without a chunk, gives what is left. */
export function chunkDecoder(encoding?: string): (chunk?: Uint8Array) => string {
  if (isLatin1(encoding)) return (chunk) => (chunk === undefined ? '' : decodeLatin1(chunk));
  const decoder = new TextDecoder(encoding ?? 'utf-8', { fatal: true });
  return (chunk) => (chunk === undefined ? decoder.decode() : decoder.decode(chunk, { stream: true }));
}

/** Whether an encoding is ISO-8859-1, which TextDecoder reads as windows-1252, so its bytes are mapped directly. */
function isLatin1(encoding: string | undefined): boolean {
  return encoding !== undefined && /^(iso-8859-1|iso_8859-1|latin1|l1)$/i.test(encoding);
}

/** Decodes ISO-8859-1 bytes to text: each byte its own code point. */
function decodeLatin1(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('latin1');
}

/** Returns the encoding a conformant parser would detect from the BOM or the XML declaration, unless it is UTF-8. */
export function detectedEncoding(bytes: Uint8Array): string | undefined {
  if (bytes[0] === BOM_HIGH && bytes[1] === BOM_LOW) return 'utf-16be';
  if (bytes[0] === BOM_LOW && bytes[1] === BOM_HIGH) return 'utf-16le';
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, DECLARATION_BYTES));
  const declared = /^<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/.exec(head)?.[1];
  return declared && !/^utf-?8$/i.test(declared) ? declared.toLowerCase() : undefined;
}

/** Returns the version the document's XML declaration names, or 1.0. */
export function declaredVersion(bytes: Uint8Array, encoding = detectedEncoding(bytes)): string {
  try {
    const head = new TextDecoder(encoding).decode(bytes.subarray(0, DECLARATION_BYTES));
    return /^\uFEFF?<\?xml\s+version\s*=\s*["']([^"']+)["']/.exec(head)?.[1] ?? '1.0';
  } catch {
    return '1.0';
  }
}

/** Reads an installed package's version from the package.json above its entry point. */
export function installedVersion(name: string): string {
  return packageVersion(name, import.meta.resolve(name));
}
