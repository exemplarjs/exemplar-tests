/** libxml2's `xmllint`, the reference for Canonical XML, which libxmljs4 has no binding for. */
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';

/** The xmllint to run: the one `XMLLINT` names, else the system one. */
export const XMLLINT = process.env['XMLLINT'] ?? '/usr/bin/xmllint';

const EXEC_OPTIONS = { maxBuffer: Number.MAX_SAFE_INTEGER } as const;

/** Canonicalizes a file by the method xmllint has an option of the same name for, which keeps comments; undefined when it fails. */
export async function xmllintCanonical(
  file: string,
  method: 'c14n' | 'c14n11' | 'exc-c14n'
): Promise<string | undefined> {
  try {
    const { stdout } = await promisify(execFile)(XMLLINT, ['--nonet', `--${method}`, file], EXEC_OPTIONS);
    return stdout;
  } catch (error) {
    // An exit code is xmllint's verdict; anything else, such as no xmllint, is a fault.
    if (typeof (error as { code?: unknown }).code === 'number') return undefined;
    throw error;
  }
}

/** The version of xmllint's libxml2, which it reports as one number, as 20913 for 2.9.13. */
export function xmllintVersion(): string {
  const { stdout, stderr } = spawnSync(XMLLINT, ['--version'], { encoding: 'utf8' });
  const release = /libxml version (\d+)(\d{2})(\d{2})/.exec(`${stdout}${stderr}`)?.slice(1) ?? ['0'];
  return release.map(Number).join('.');
}
