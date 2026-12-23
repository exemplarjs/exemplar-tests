import type { Adapter } from './adapter.ts';
import { canonicalFromText } from './canonical.ts';
import { decode } from './decode.ts';
import { type DomNode, writeDomTree } from './dom-tree.ts';
import { loadSaxonJs } from './saxon-js-loader.ts';
import { saxonJs2XPathAdapter } from './saxon-js-xpath.ts';
import { saxonJsXsltTasks } from './saxon-js-xslt.ts';
import { adapterOf, treeTask } from './tasks.ts';
import { xpathTasks } from './xpath-workload.ts';

/** Parses text with Saxon-JS's own parser, which reads no DTD. */
function parse(text: string): Promise<unknown> {
  return loadSaxonJs().getResource({ text, type: 'xml' });
}

/** Builds the XDM tree its XPath and XSLT run on. */
const xdm = treeTask(
  (input) => parse(decode(input.bytes)),
  async (document) => ((await document) === null ? 0 : 1)
);

/** Saxon-JS 2, Saxonica's XSLT and XPath processor in JavaScript; each call keeps stylesheets of its own. */
export function createSaxonJs2Adapter(): Adapter {
  const { name, version } = saxonJs2XPathAdapter;
  return adapterOf(
    {
      name,
      version,
      parse: canonicalFromText(async (writer, text) => writeDomTree((await parse(text)) as DomNode, writer)),
    },
    { xdm, ...xpathTasks(saxonJs2XPathAdapter), ...saxonJsXsltTasks() }
  );
}
