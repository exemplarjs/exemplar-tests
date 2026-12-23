import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as catalog from '@exemplarjs/catalog';
import * as dom from '@exemplarjs/dom';
import { cjkDecoders } from '@exemplarjs/encodings-cjk';
import * as writer from '@exemplarjs/writer';
import * as xdm from '@exemplarjs/xdm';
import * as xml from '@exemplarjs/xml';
import * as files from '@exemplarjs/xml/resolvers/file';
import * as xpath from '@exemplarjs/xpath';
import * as xslt from '@exemplarjs/xslt';
import { installedVersion } from './decode.ts';

/** Counts recoverable errors and warnings rather than throwing them, so they do not reject a well-formed document. */
export const QUIET: xml.ErrorHandler = { error: () => undefined, warning: () => undefined };

/** Whether a processor is run through its synchronous API or its async one. */
export type ExecutionMode = 'sync' | 'async';

/** The options that read the external DTDs and entities a document's `file:` URIs name, through a resolver. */
export function fileAccessOptions(entityResolver: xml.EntityResolver): xml.InputOptions {
  return { accessExternalDTD: ['file'], accessExternalEntities: ['file'], entityResolver };
}

/** The packages the workloads run with, as this workspace links them. */
const PACKAGES = { xml, dom, writer, files, xdm, xpath, xslt, catalog };
type Packages = Readonly<typeof PACKAGES>;

/** One build of exemplar, with how the workloads that read XML read it; a build from before a package was made lacks its workloads. */
export type ExemplarBuild = { readonly version: string; readonly inputOptions: xml.InputOptions } & Pick<
  Packages,
  'xml' | 'dom' | 'writer'
> & { readonly [Name in keyof Packages]: Packages[Name] | undefined };

/** The build this workspace links. */
export const LINKED_BUILD: ExemplarBuild = {
  version: installedVersion('@exemplarjs/xml'),
  inputOptions: { errorHandler: QUIET, decoders: cjkDecoders },
  ...PACKAGES,
};

/** Loads one built module. */
async function load<T>(file: string): Promise<T> {
  return (await import(pathToFileURL(file).href)) as T;
}

/** Loads the build another checkout has, such as `main`'s, with the decoders it was built with. */
export async function loadBuild(checkout: string, version: string): Promise<ExemplarBuild> {
  const distFile = (name: string, file = 'index.js'): string => path.join(checkout, 'packages', name, 'dist', file);
  const loadIfBuilt = async <T>(file: string): Promise<T | undefined> => (existsSync(file) ? load<T>(file) : undefined);
  const cjk = await loadIfBuilt<typeof import('@exemplarjs/encodings-cjk')>(distFile('encodings-cjk'));
  return {
    version,
    inputOptions: { errorHandler: QUIET, ...(cjk && { decoders: cjk.cjkDecoders }) },
    xml: await load(distFile('xml')),
    dom: await load(distFile('dom')),
    writer: await load(distFile('writer')),
    files: await loadIfBuilt(distFile('xml', 'resolvers/file.js')),
    xdm: await loadIfBuilt(distFile('xdm')),
    xpath: await loadIfBuilt(distFile('xpath')),
    xslt: await loadIfBuilt(distFile('xslt')),
    catalog: await loadIfBuilt(distFile('catalog')),
  };
}
