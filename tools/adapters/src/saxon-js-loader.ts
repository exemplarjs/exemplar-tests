import { createRequire } from 'node:module';
import type SaxonJS from 'saxon-js';

let processor: typeof SaxonJS | undefined;

/** Saxon-JS, loaded on first use; it raises `Error.stackTraceLimit` as it loads, which is put back for the other libraries. */
export function loadSaxonJs(): typeof SaxonJS {
  if (processor === undefined) {
    const limit = Error.stackTraceLimit;
    try {
      processor = createRequire(import.meta.url)('saxon-js') as typeof SaxonJS;
    } finally {
      Error.stackTraceLimit = limit;
    }
  }
  return processor;
}
