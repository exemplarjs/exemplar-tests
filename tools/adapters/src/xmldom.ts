import { DOMParser, type Document, onErrorStopParsing } from '@xmldom/xmldom';
import type { Adapter } from './adapter.ts';
import { canonicalFromText } from './canonical.ts';
import { decode } from './decode.ts';
import { writeDomTree } from './dom-tree.ts';
import { packageAdapter, treeTask } from './tasks.ts';

/** @xmldom/xmldom, a W3C DOM in JavaScript, which reads no DTD, internal or external; each call makes a parser of its own. */
export function createXmldomAdapter(): Adapter {
  // It stops at errors, with its other options at their defaults.
  const parser = new DOMParser({ onError: onErrorStopParsing });
  const parse = (text: string): Document => parser.parseFromString(text, 'text/xml');
  return packageAdapter(
    '@xmldom/xmldom',
    canonicalFromText((writer, text) => writeDomTree(parse(text), writer)),
    {
      tree: treeTask(
        (input) => parse(decode(input.bytes)),
        (document) => (document.documentElement === null ? 0 : 1)
      ),
    }
  );
}
