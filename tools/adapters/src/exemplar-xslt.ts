import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { XdmDocumentBuilder, XdmNode } from '@exemplarjs/xdm';
import type { InputOptions, Source, URIResolver } from '@exemplarjs/xml';
import type { TransformOptions, XsltCompiler, XsltExecutable } from '@exemplarjs/xslt';
import type { Input } from './adapter.ts';
import { type ExecutionMode, type ExemplarBuild, QUIET, fileAccessOptions } from './exemplar-build.ts';
import type { Task, Tasks } from './tasks.ts';
import { TINY_DOCUMENT } from './xpath-workload.ts';

/** How many times the `xslt-compile` workload compiles the dataset's stylesheet in one pass. */
export const STYLESHEET_COMPILES = 10;

/** The stylesheet an input names; the XSLT workloads run only on datasets that name one. */
export function stylesheetOf(input: Input): string {
  if (input.stylesheet === undefined) throw new Error('The XSLT workloads need a dataset with a stylesheet');
  return input.stylesheet;
}

/** The stylesheet an input names, as a source with its location, for its imports and includes to resolve against. */
function stylesheetSource(input: Input): Source {
  const file = stylesheetOf(input);
  return { text: readFileSync(file, 'utf8'), systemId: pathToFileURL(file).href };
}

/** What a transforming workload prepares: the document parsed, the stylesheet compiled, and the run's options, before timing. */
interface PreparedTransform {
  readonly document: XdmNode;
  readonly executable: XsltExecutable;
  readonly options: TransformOptions;
}

/** The two ways of running exemplar's processor; `transform` gives the length of the principal result as serialized. */
interface XsltStrategy {
  readonly compile: (compiler: XsltCompiler, source: Source) => XsltExecutable | Promise<XsltExecutable>;
  readonly transform: (prepared: PreparedTransform) => number | Promise<number>;
  /** Compiles a stylesheet `STYLESHEET_COMPILES` times, each with a new compiler, and runs each over a document. */
  readonly compileAndRunRepeatedly: (
    createCompiler: () => XsltCompiler,
    source: Source,
    document: XdmNode,
    options: TransformOptions
  ) => number | Promise<number>;
}
const XSLT_STRATEGIES: Readonly<Record<ExecutionMode, XsltStrategy>> = {
  sync: {
    compile: (compiler, source) => compiler.compile(source),
    transform: ({ document, executable, options }) => executable.transform(document, options).length,
    compileAndRunRepeatedly(createCompiler, source, document, options) {
      for (let repeat = 0; repeat < STYLESHEET_COMPILES; repeat++)
        createCompiler().compile(source).transform(document, options);
      return STYLESHEET_COMPILES;
    },
  },
  async: {
    compile: (compiler, source) => compiler.compileAsync(source),
    transform: ({ document, executable, options }) =>
      executable.transformAsync(document, options).then((output) => output.length),
    async compileAndRunRepeatedly(createCompiler, source, document, options) {
      for (let repeat = 0; repeat < STYLESHEET_COMPILES; repeat++) {
        // eslint-disable-next-line no-await-in-loop -- each compilation is timed in turn
        const executable = await createCompiler().compileAsync(source);
        // eslint-disable-next-line no-await-in-loop -- each compilation is timed in turn
        await executable.transformAsync(document, options);
      }
      return STYLESHEET_COMPILES;
    },
  },
};

/** Run options that ignore a stylesheet's secondary results, which no workload counts, and its messages and warnings. */
const QUIET_TRANSFORM_OPTIONS: TransformOptions = { resultDocumentHandler: () => undefined, listener: {} };

/** Creates a catalog resolver for a catalog file, which leaves what it does not map to the file resolvers. */
function createCatalogResolver(file: string, { catalog }: ExemplarBuild): URIResolver {
  if (catalog === undefined) throw new Error(`This exemplar build cannot read the catalog ${file}`);
  return catalog.catalogResolver({ files: [pathToFileURL(file).href], resolution: 'continue' });
}

/** What reads a stylesheet's modules and the documents it loads as it runs: a resolver and a builder. */
interface StylesheetResources {
  readonly uriResolver: URIResolver;
  readonly builder: XdmDocumentBuilder;
}

/** The XSLT workloads through the processor of a build that has one, by `compile` and `transform` or by their async forms. */
export function exemplarXsltTasks(build: ExemplarBuild, mode: ExecutionMode): Tasks {
  const { xml, files, xdm, xslt } = build;
  if (!files || !xdm || !xslt) return {};
  const { compile, transform, compileAndRunRepeatedly } = XSLT_STRATEGIES[mode];
  const createBuilder = (options?: InputOptions) =>
    new xdm.XdmDocumentBuilder(new xml.XMLInputFactory({ errorHandler: QUIET, ...options }));
  const builder = createBuilder();

  // What reads an input's stylesheet and the documents it loads: through the input's catalog first, if it has one, then
  // the files below the stylesheet root and below the document's dataset, with the external entities they declare.
  const createResources = (input: Input): StylesheetResources => {
    const stylesheetFileResolver = files.fileResolver({
      root: input.stylesheetRoot ?? path.dirname(stylesheetOf(input)),
    });
    const documentFileResolver =
      input.documentRoot === undefined ? undefined : files.fileResolver({ root: input.documentRoot });
    const catalogResolver = input.catalog === undefined ? undefined : createCatalogResolver(input.catalog, build);
    const uriResolver: URIResolver = {
      resolve: (href, base) =>
        catalogResolver?.resolve(href, base) ??
        stylesheetFileResolver.resolve(href, base) ??
        documentFileResolver?.resolve(href, base),
    };
    return { uriResolver, builder: createBuilder(fileAccessOptions(stylesheetFileResolver)) };
  };
  // Each stylesheet has one resolver, so a catalog is read once, as a program keeps its resolver, and is compiled once.
  const resourcesByStylesheet = new Map<string, StylesheetResources>();
  const resourcesOf = (input: Input) =>
    resourcesByStylesheet.getOrInsertComputed(stylesheetOf(input), () => createResources(input));
  const executables = new Map<string, XsltExecutable | Promise<XsltExecutable>>();

  const transformTask = (method: 'html' | 'xml'): Task => ({
    async prepare(input): Promise<PreparedTransform> {
      const document = builder.parse({ bytes: input.bytes, systemId: pathToFileURL(input.path).href });
      // A stylesheet reads the documents it loads through the same resolver as its modules.
      const resources = resourcesOf(input);
      const executable = await executables.getOrInsertComputed(stylesheetOf(input), () =>
        compile(new xslt.XsltCompiler({ resources }), stylesheetSource(input))
      );
      return {
        document,
        executable,
        options: { ...QUIET_TRANSFORM_OPTIONS, serialization: { method, indent: false }, resources },
      };
    },
    run: (_input, prepared) => transform(prepared as PreparedTransform),
  });
  return {
    'xslt-html': transformTask('html'),
    'xslt-xml': transformTask('xml'),
    'xslt-compile': {
      run(input) {
        const resources = resourcesOf(input);
        // Each compile has a compiler of its own, as a caller compiling a new stylesheet does.
        const createCompiler = () => new xslt.XsltCompiler({ resources });
        const options = { ...QUIET_TRANSFORM_OPTIONS, resources };
        return compileAndRunRepeatedly(createCompiler, stylesheetSource(input), builder.parse(TINY_DOCUMENT), options);
      },
    },
  };
}
