import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type SaxonJS from 'saxon-js';
import { sha256 } from '@exemplarjs/test-common';
import { byCodeUnit } from '@exemplarjs/xml/internal';
import { decode, installedVersion } from './decode.ts';
import { STYLESHEET_COMPILES, stylesheetOf } from './exemplar-xslt.ts';
import { loadSaxonJs } from './saxon-js-loader.ts';
import type { Task, Tasks } from './tasks.ts';
import { TINY_DOCUMENT } from './xpath-workload.ts';

/** The command-line compiler that writes a stylesheet as SEF for Saxon-JS 2. */
const COMPILER = 'xslt3';

/** Where the SEF files are kept between processes, by stylesheet and what it was compiled from. */
const SEF_DIRECTORY = path.join(tmpdir(), 'exemplar-bench-sef');

/** How many characters of the hash name a SEF file. */
const KEY_LENGTH = 16;

/** What a stylesheet's SEF is compiled from: the compiler's version and every stylesheet beside it, which it may import. */
function sefKey(file: string): string {
  const folder = path.dirname(file);
  const modules = readdirSync(folder)
    .filter((name) => name.endsWith('.xsl'))
    .toSorted(byCodeUnit)
    .map((name) => `${name}\n${readFileSync(path.join(folder, name), 'utf8')}`);
  return sha256([installedVersion(COMPILER), ...modules].join('\0')).slice(0, KEY_LENGTH);
}

/** The SEF file of a stylesheet, written by its compiler unless it is there from an earlier run. */
function sefFile(file: string): string {
  const key = sefKey(file);
  const sef = path.join(SEF_DIRECTORY, `saxon-js-${path.basename(file, '.xsl')}-${key}.sef.json`);
  if (existsSync(sef)) return sef;
  mkdirSync(SEF_DIRECTORY, { recursive: true });
  const compiler = createRequire(import.meta.url).resolve(`${COMPILER}/xslt3.js`);
  // Moved into place once whole, so that an interrupted compilation leaves nothing a later run would read.
  const partial = `${sef}.${process.pid}.partial`;
  execFileSync(process.execPath, [compiler, `-xsl:${file}`, `-export:${partial}`, '-nogo', '-relocate:on'], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  renameSync(partial, sef);
  return sef;
}

/** Loads a stylesheet's `stylesheetInternal`: what a first transform, over a one-element document, gives back for reuse. */
function loadStylesheetInternal(file: string): unknown {
  const result = loadSaxonJs().transform({
    stylesheetFileName: sefFile(file),
    sourceText: TINY_DOCUMENT,
    destination: 'serialized',
  });
  return result.stylesheetInternal;
}

/** The `fn:transform` call the `xslt-compile` workload makes: the stylesheet given as text, compiled and run over a tiny document. */
const COMPILE_AND_RUN =
  "transform(map{'stylesheet-text': $text, 'stylesheet-base-uri': $base, 'source-node': parse-xml($tiny), 'delivery-format': 'serialized', 'cache': false()})?output";

/** What a transforming workload prepares: a run of the stylesheet's internal form over the document, written by the workload's method. */
type PreparedTransform = Parameters<typeof SaxonJS.transform>[0];

/** The XSLT workloads through Saxon-JS: the transforms run the stylesheet compiled beforehand by its command-line compiler. */
export function saxonJsXsltTasks(): Tasks {
  // Each stylesheet's internal form is read once, by path; one the compiler rejects fails every document with the same error.
  const stylesheetInternals = new Map<string, Promise<unknown>>();
  const transformTask = (method: 'html' | 'xml'): Task => ({
    async prepare(input): Promise<PreparedTransform> {
      const stylesheetInternal = await stylesheetInternals.getOrInsertComputed(stylesheetOf(input), (file) =>
        Promise.try(loadStylesheetInternal, file)
      );
      const sourceNode = await loadSaxonJs().getResource({ text: decode(input.bytes), type: 'xml' });
      return { stylesheetInternal, sourceNode, destination: 'serialized', outputProperties: { method, indent: false } };
    },
    run(_input, prepared) {
      const options = prepared as PreparedTransform;
      if (options.sourceNode === null || options.sourceNode === undefined) throw new Error('Saxon-JS read no document');
      return loadSaxonJs().transform(options).principalResult.length;
    },
  });
  return {
    'xslt-html': transformTask('html'),
    'xslt-xml': transformTask('xml'),
    'xslt-compile': {
      run(input) {
        const file = stylesheetOf(input);
        const params = { text: readFileSync(file, 'utf8'), base: pathToFileURL(file).href, tiny: TINY_DOCUMENT };
        for (let repeat = 0; repeat < STYLESHEET_COMPILES; repeat++)
          loadSaxonJs().XPath.evaluate(COMPILE_AND_RUN, null, { params });
        return STYLESHEET_COMPILES;
      },
    },
  };
}
