import { byCodeUnit } from '@exemplarjs/xml/internal';
import {
  type CanonicalForm,
  type Configuration,
  type ParseOptions,
  type Source,
  type XmlParser,
  rejection,
} from './adapter.ts';
import { declaredVersion, decode } from './decode.ts';

/** The markup characters, which have references by name; the forms write any other character they escape by its number. */
const NAMED_REFERENCES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** What the canonical forms escape in XML 1.0, and in XML 1.1: there every control character but NUL. */
const ESCAPED_CHARACTERS = /[&<>"\t\n\r]/g;
const ESCAPED_CHARACTERS_11 = /[&<>"[\p{Cc}--\0]]/gv;

/** Writes the XML Test Suite's first or second canonical form from parse events. */
export class CanonicalWriter {
  readonly #form: CanonicalForm;
  readonly #output: string[] = [];
  /** The public and system identifiers of the notations declared, by name. */
  readonly #notations = new Map<string, readonly [string | undefined, string | undefined]>();
  #isVersion11 = false;
  #depth = 0;
  #rootName = '';
  /** Where the root start tag sits in the output, which the second form's DOCTYPE goes before. */
  #rootIndex = -1;

  constructor(form: CanonicalForm) {
    this.#form = form;
  }

  /** Selects the XML 1.1 variant: an XML declaration, and references for C0 and C1 controls. */
  version(version: string | undefined): void {
    this.#isVersion11 = version === '1.1';
  }

  /** Writes a start tag, with its attributes sorted by name. */
  startElement(name: string, attributes: Iterable<readonly [string, string]>): void {
    if (this.#depth === 0 && this.#rootIndex === -1) {
      this.#rootName = name;
      this.#rootIndex = this.#output.length;
    }
    let tag = `<${name}`;
    for (const [attribute, value] of [...attributes].toSorted(([a], [b]) => byCodeUnit(a, b)))
      tag += ` ${attribute}="${this.#escape(value)}"`;
    this.#output.push(`${tag}>`);
    this.#depth++;
  }

  /** Writes an end tag. */
  endElement(name: string): void {
    this.#output.push(`</${name}>`);
    this.#depth--;
  }

  /** Writes character data; text outside the root element is not part of the form. */
  text(data: string): void {
    if (this.#depth > 0) this.cdata(data);
  }

  /** Writes a CDATA section's content as character data. */
  cdata(data: string): void {
    this.#output.push(this.#escape(data));
  }

  /** Writes a processing instruction; an XML declaration reported as one is dropped. */
  processingInstruction(target: string, data: string): void {
    if (target !== 'xml') this.#output.push(`<?${target} ${data}?>`);
  }

  /** Records a notation declaration for the second form. */
  notation(name: string, publicId?: string | null, systemId?: string | null): void {
    this.#notations.set(name, [publicId ?? undefined, systemId ?? undefined]);
  }

  /** Returns the document in canonical form. */
  toString(): string {
    const declaration = this.#isVersion11 ? '<?xml version="1.1"?>' : '';
    const split = Math.max(0, this.#rootIndex);
    return declaration + this.#output.slice(0, split).join('') + this.#doctype() + this.#output.slice(split).join('');
  }

  #escape(data: string): string {
    const pattern = this.#isVersion11 ? ESCAPED_CHARACTERS_11 : ESCAPED_CHARACTERS;
    return data.replaceAll(pattern, (character) => NAMED_REFERENCES[character] ?? `&#${character.codePointAt(0)};`);
  }

  #doctype(): string {
    if (this.#form === 'first' || this.#notations.size === 0) return '';
    let out = `<!DOCTYPE ${this.#rootName} [\n`;
    for (const [name, [publicId, systemId]] of [...this.#notations].toSorted(([a], [b]) => byCodeUnit(a, b))) {
      if (publicId === undefined) out += `<!NOTATION ${name} SYSTEM '${systemId ?? ''}'>\n`;
      else if (systemId === undefined) out += `<!NOTATION ${name} PUBLIC '${publicId}'>\n`;
      else out += `<!NOTATION ${name} PUBLIC '${publicId}' '${systemId}'>\n`;
    }
    return `${out}]>\n`;
  }
}

/** What a writing callback may give: the number of validity errors found, or nothing for a library that reports none. */
type ValidityErrorCount = number | void;

/** A parser's `parse`, from what reads a document into the canonical writer; what that throws rejects the document. */
export function canonicalBy(
  write: (
    writer: CanonicalWriter,
    source: Source,
    options: ParseOptions,
    configuration: Configuration
  ) => ValidityErrorCount | Promise<ValidityErrorCount>
): XmlParser['parse'] {
  return async (source, configuration, form, options = {}) => {
    const writer = new CanonicalWriter(form);
    try {
      writer.version(declaredVersion(source.bytes));
      const validityErrors = (await write(writer, source, options, configuration)) ?? 0;
      return { accepted: true, canonical: writer.toString(), validityErrors };
    } catch (error) {
      return rejection(error);
    }
  };
}

/** As `canonicalBy`, for a parser that takes strings, under every configuration alike. */
export function canonicalFromText(
  write: (writer: CanonicalWriter, text: string, options: ParseOptions) => void | Promise<void>
): XmlParser['parse'] {
  return canonicalBy((writer, { bytes }, options) => write(writer, decode(bytes), options));
}
