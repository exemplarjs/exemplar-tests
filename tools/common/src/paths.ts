import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repository root. */
export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/** Where the suites and datasets are kept, in version control. */
export const DATA = path.join(ROOT, 'data');

/** The version of an installed package, from the package.json above its entry point, as `import.meta.resolve` gives it. */
export function packageVersion(name: string, entry: string): string {
  let directory = path.dirname(fileURLToPath(entry));
  while (directory !== path.dirname(directory)) {
    const file = path.join(directory, 'package.json');
    if (existsSync(file)) {
      const json = JSON.parse(readFileSync(file, 'utf8')) as { name?: string; version?: string };
      if (json.name === name && json.version !== undefined) return json.version;
    }
    directory = path.dirname(directory);
  }
  throw new Error(`Cannot find the installed version of ${name}`);
}
