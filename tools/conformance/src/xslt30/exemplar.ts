/** Runs XSLT tests with exemplar, by its sync methods or its async ones. */
import { readFileSync } from 'node:fs';
import { ANSWERS, type Answer, fileAccessOptions } from '@exemplarjs/adapters';
import { LIMITS } from '@exemplarjs/test-common';
import { isNode, XdmDocumentBuilder, type XdmNode, type XdmValue } from '@exemplarjs/xdm';
import { xincludeProcessor } from '@exemplarjs/xinclude';
import { type Source, type URIResolver, XMLInputFactory } from '@exemplarjs/xml';
import { fileResolver } from '@exemplarjs/xml/resolvers/file';
import { type ResourceOptions, XPathCompiler } from '@exemplarjs/xpath';
import {
  type RunOptions,
  type TemplateRunOptions,
  type TransformOptions,
  XsltCompiler,
  type XsltExecutable,
  type XsltPackage,
} from '@exemplarjs/xslt';
import type { Runner } from '../suite.ts';
import { type Outcome, type RaisedError, toRaisedError } from '../test-sets/assertions.ts';
import { restartTimeLimit } from '../workers.ts';
import { toDocument } from './assertions.ts';
import type { TestParam, XsltTest } from './catalog.ts';
import { asXml, isSerializationError, once, type ResultDocument, type XsltResult } from './result.ts';

/** A yield interval so short that the async methods' loops yield at every clock reading, so their continuations are run. */
const SHORTEST_YIELD_INTERVAL = Number.MIN_VALUE;

const files = fileResolver({ root: '/' });

// Source documents and stylesheets read the DTDs and external entities they name, as the tests that depend on them expect.
const factorySettings = { ...fileAccessOptions(files), limits: LIMITS } as const;
const builder = new XdmDocumentBuilder(new XMLInputFactory(factorySettings));
/** Reads the source documents a test marks for XInclude processing. */
const xincludeBuilder = new XdmDocumentBuilder(
  new XMLInputFactory({ ...factorySettings, xinclude: xincludeProcessor() })
);

/** A file, by its URI, to parse or compile. */
function fileSource(uri: string): Source {
  return { bytes: readFileSync(new URL(uri.split('#')[0] ?? '')), systemId: uri };
}

/** The value of an expression a test gives. */
function valueOf(expression: string): XdmValue {
  return new XPathCompiler().compile(expression).evaluate();
}

/** Parameters with their values, by name. */
function valuesOf(params: readonly TestParam[]): Record<string, XdmValue> {
  return Object.fromEntries(params.map(({ name, select }) => [name, valueOf(select)]));
}

/** A test's source: its document, parsed, or what its expression makes. */
function sourceNodeOf({ source, testSetURI }: XsltTest): XdmNode | undefined {
  if (source === undefined) return undefined;
  const { file, content, expression, xinclude } = source;
  if (file !== undefined) return (xinclude ? xincludeBuilder : builder).parse(fileSource(file));
  if (expression !== undefined) return valueOf(expression).at(0) as XdmNode;
  return builder.parse({ text: content ?? '', systemId: testSetURI });
}

/** The `href` of an `xml-stylesheet` processing instruction. */
const STYLESHEET_PI = /<\?xml-stylesheet\s[^?]*?href=(["'])(.*?)\1/v;

/** The URI of the stylesheet a test names, or of the one its source document names in an `xml-stylesheet` processing instruction. */
function stylesheetOf({ stylesheet, source }: XsltTest): string {
  if (stylesheet !== undefined) return stylesheet;
  const file = source?.file;
  const href = file === undefined ? undefined : STYLESHEET_PI.exec(readFileSync(new URL(file), 'utf8'))?.[2];
  if (href === undefined) throw new Error('Neither the test nor its source names a stylesheet');
  return new URL(href, file).href;
}

/** Creates a resolver that reads the suite's files, answering as `answer` says. */
function createResolver(answer: Answer): URIResolver {
  return { resolve: (href, base, request) => answer(files.resolve(href, base, request)) };
}

/** The resources a run reads through: the suite's files and the test's collections. */
function resourcesOf(test: XsltTest, answer: Answer): ResourceOptions {
  const parsed = new Map<string, XdmNode>();
  /** A collection member: the document a URI names, or for a URI with a fragment the element of that ID, parsed once a test. */
  const memberOf = (uri: string): string | XdmNode => {
    const [file = '', id] = uri.split('#');
    if (id === undefined) return uri;
    return parsed.getOrInsertComputed(file, () => builder.parse(fileSource(file))).elementById(id) ?? uri;
  };
  return {
    uriResolver: createResolver(answer),
    builder,
    collectionResolver: {
      resolveCollection: (uri = '') => answer(test.collections[uri]?.map((member) => memberOf(member))),
    },
  };
}

/** A test's compiled stylesheet, after its library packages, compiled in whatever order their uses of each other allow. */
async function compile(test: XsltTest, isAsync: boolean): Promise<XsltExecutable> {
  const packages: XsltPackage[] = [];
  const createCompiler = () =>
    new XsltCompiler({
      resources: { uriResolver: createResolver(isAsync ? ANSWERS.async : ANSWERS.sync), builder },
      staticParameters: valuesOf(test.staticParams),
      enableAssertions: test.enableAssertions,
      packages,
      listener: {},
    });
  let pending = test.packages;
  while (pending.length > 0) {
    // One that cannot compile yet is tried again once more packages are compiled.
    const failures = new Map<string, unknown>();
    for (const file of pending) {
      try {
        const source = fileSource(file);
        const compiler = createCompiler();
        // eslint-disable-next-line no-await-in-loop -- each package may use one compiled before it
        packages.push(await (isAsync ? compiler.compilePackageAsync(source) : compiler.compilePackage(source)));
      } catch (error) {
        failures.set(file, error);
      }
    }
    if (failures.size === pending.length) throw failures.get(pending[0] as string);
    pending = [...failures.keys()];
  }
  const stylesheet = fileSource(stylesheetOf(test));
  return isAsync ? createCompiler().compileAsync(stylesheet) : createCompiler().compile(stylesheet);
}

/** What a test gives each kind of run: those that start with a function, with a template, and with any. */
interface TestOptions {
  readonly functionOptions: RunOptions;
  readonly templateOptions: TemplateRunOptions;
  readonly transformOptions: TransformOptions;
}

/** The options a test's stylesheet runs with, sending its messages and secondary results to those given. */
function optionsOf(
  test: XsltTest,
  source: XdmNode | undefined,
  messages: XdmValue[],
  secondary: Map<string, ResultDocument>
): TestOptions {
  const { selection, initialTemplate, initialMode, baseOutputURI } = test;
  const resources = resourcesOf(test, ANSWERS.sync);
  const selected =
    selection === undefined
      ? undefined
      : new XPathCompiler({ baseURI: test.testSetURI }).compile(selection).evaluate(source, { resources });
  const globalContextItem = test.selectsGlobalContext ? selected?.at(0) : undefined;
  const functionOptions: RunOptions = {
    parameters: valuesOf(test.params),
    ...(globalContextItem !== undefined && { globalContextItem }),
    resources,
    yieldInterval: SHORTEST_YIELD_INTERVAL,
    listener: {
      message: ({ content }) => {
        messages.push(content);
      },
    },
  };
  const templateOptions: TemplateRunOptions = {
    ...functionOptions,
    templateParameters: valuesOf(test.templateParams),
    tunnelParameters: valuesOf(test.tunnelParams),
    ...(initialMode !== undefined && { initialMode }),
    ...(baseOutputURI !== undefined && { baseOutputURI }),
    resultDocumentHandler: (result) => {
      const { value } = result;
      const document = () => {
        const [only] = value;
        if (value.length !== 1 || only === undefined || !isNode(only)) throw new Error('The result is not a document');
        return only;
      };
      secondary.set(result.uri, { document, serialized: () => result.serialize() });
    },
  };
  const transformOptions: TransformOptions = {
    ...templateOptions,
    // A run that starts at a named template has no use for the items a test selects, and refuses them.
    ...(initialTemplate !== undefined && { initialTemplate }),
    ...(initialTemplate === undefined && selected !== undefined && { initialMatchSelection: selected }),
  };
  return { functionOptions, templateOptions, transformOptions };
}

/** What a run gave, kept so that an assertion that asks for it later gets its value or its error. */
async function settled<Value>(run: () => Value | Promise<Value>): Promise<() => Value> {
  try {
    const value = await run();
    return () => value;
  } catch (error) {
    return () => {
      throw error;
    };
  }
}

/** Compiles and runs a test's stylesheet; a function or a template's raw result runs at once, as neither has an async form. */
async function run(test: XsltTest, isAsync: boolean): Promise<XsltResult> {
  const executable = await compile(test, isAsync);
  const source = sourceNodeOf(test);
  const messages: XdmValue[] = [];
  const secondary = new Map<string, ResultDocument>();
  const { functionOptions, templateOptions, transformOptions } = optionsOf(test, source, messages, secondary);
  const { initialFunction, initialTemplate } = test;
  if (initialFunction !== undefined) {
    const args = initialFunction.args.map((arg) => valueOf(arg));
    const result = executable.callFunction(initialFunction.name, args, functionOptions);
    const document = once(() => toDocument(result));
    return { document, serialized: () => asXml(document()), value: () => result, secondary, messages };
  }
  const options = { ...transformOptions, resources: resourcesOf(test, isAsync ? ANSWERS.async : ANSWERS.sync) };
  const serialized = await settled(() =>
    isAsync ? executable.transformAsync(source, options) : executable.transform(source, options)
  );
  let serializationError: RaisedError | undefined;
  try {
    serialized();
  } catch (error) {
    serializationError = toRaisedError(error);
    if (!isSerializationError(serializationError.code)) throw error;
  }
  // The messages of one run only: the tree is made by running again, which has the time limit to itself.
  const firstRunMessages = [...messages];
  restartTimeLimit();
  const document = await settled(() =>
    isAsync ? executable.transformToDocumentAsync(source, options) : executable.transformToDocument(source, options)
  );
  const isRawTemplateResult = test.isRawResult && initialTemplate !== undefined;
  return {
    document,
    serialized,
    ...(isRawTemplateResult && {
      value: once(() => {
        restartTimeLimit();
        return executable.callTemplate(initialTemplate, templateOptions);
      }),
    }),
    secondary,
    messages: firstRunMessages,
    serializationError,
  };
}

/** What runs tests with exemplar, by its sync methods or its async ones. */
export function exemplarRunner(isAsync: boolean): Runner<XsltTest, Outcome<XsltResult>> {
  return {
    async run(test): Promise<Outcome<XsltResult>> {
      try {
        return { kind: 'value', ...(await run(test, isAsync)) };
      } catch (error) {
        return { kind: 'error', ...toRaisedError(error) };
      }
    },
  };
}
