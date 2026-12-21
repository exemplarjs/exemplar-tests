import { Parser } from 'htmlparser2';
import type { Adapter } from './adapter.ts';
import { canonicalFromText } from './canonical.ts';
import { type Counter, attributeLength, instructionLength, localLength, splitInstruction } from './content.ts';
import { packageAdapter, pushTasks } from './tasks.ts';

/** Splits htmlparser2's `?target data` into the target and data; it leaves out the closing `?` itself. */
function instruction(raw: string): [string, string] {
  return splitInstruction(raw.replace(/^\?/, ''));
}

/** Creates a parser whose handlers count the content `content.ts` defines. */
function createCounter(): Counter<Parser> {
  let total = 0;
  let depth = 0;
  const parser = new Parser(
    {
      onopentag: (name, attributes) => {
        depth++;
        total += localLength(name);
        for (const key in attributes) total += attributeLength(key, attributes[key] ?? '');
      },
      onclosetag: () => {
        depth--;
      },
      ontext: (text) => {
        if (depth > 0) total += text.length;
      },
      onprocessinginstruction: (_name, data) => {
        if (!data.startsWith('!')) total += instructionLength(...instruction(data));
      },
    },
    { xmlMode: true }
  );
  return { parser, total: () => total };
}

/** htmlparser2 in XML mode, a fast and lenient push parser, which recovers from errors rather than rejecting. */
export const htmlparser2Adapter: Adapter = packageAdapter(
  'htmlparser2',
  canonicalFromText((writer, text) => {
    let inCdata = false;
    const parser = new Parser(
      {
        onopentag: (name, attributes) => writer.startElement(name, Object.entries(attributes)),
        onclosetag: (name) => writer.endElement(name),
        ontext: (data) => (inCdata ? writer.cdata(data) : writer.text(data)),
        oncdatastart: () => {
          inCdata = true;
        },
        oncdataend: () => {
          inCdata = false;
        },
        onprocessinginstruction: (_name, data) => {
          if (!data.startsWith('!')) writer.processingInstruction(...instruction(data));
        },
      },
      { xmlMode: true }
    );
    parser.end(text);
  }),
  pushTasks(
    createCounter,
    (parser, text) => parser.end(text),
    (parser) => parser.end()
  )
);
