import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  type Dependency,
  type ImplicitDependencies,
  type SuiteTest,
  expandedName,
  readCatalog,
} from '../test-sets/catalog.ts';
import { type XmlElement, EMPTY_ELEMENT, attribute, childNamed, childrenNamed } from '../xml-element.ts';

/** What a test writes for the file of its output to ask for no base output URI, and the file used when it names none. */
const NO_OUTPUT = '#absent';
const DEFAULT_OUTPUT = 'results/principal.xml';

/** The requirements a test set or test case states, each an element named for what it is about. */
function readDependencies(element: XmlElement): Dependency[] {
  return childrenNamed(element, 'dependencies').flatMap(({ children }) =>
    children.map((dependency) => ({
      type: dependency.name,
      value: attribute(dependency, 'value'),
      satisfied: dependency.attributes.get('satisfied') !== 'false',
    }))
  );
}

/** The `name` of an element as `Q{uri}local`; undefined when the element or the name is missing. */
function nameOf(element: XmlElement | undefined): string | undefined {
  const name = element?.attributes.get('name');
  return element && name && expandedName(element, name);
}

/** A parameter a test sets, by the expression that gives its value. */
export type TestParam = ReturnType<typeof paramsOf>[number];

/** The parameters an element sets whose flag attribute has the value given, each value as the atomic type the catalog gives it, if any. */
function paramsOf(element: XmlElement | undefined, flag: 'static' | 'tunnel', value: 'yes' | 'no') {
  return childrenNamed(element ?? EMPTY_ELEMENT, 'param')
    .filter((param) => (attribute(param, flag) === 'yes') === (value === 'yes'))
    .map((param) => {
      const select = attribute(param, 'select');
      const type = attribute(param, 'as').trim();
      return { name: nameOf(param) ?? '', select: /^xs:[A-Za-z]+$/.test(type) ? `${type}(${select})` : select };
    });
}

/** The URI of a file named by its path from a directory. */
function fileURI(directory: string, file: string): string {
  return pathToFileURL(path.resolve(directory, file)).href;
}

/** The source an environment gives as the context item: a document in a file, or written in the catalog, or what an expression makes. */
function readSource(environment: XmlElement, directory: string) {
  const source = childrenNamed(environment, 'source').find((each) => each.attributes.get('role') === '.');
  if (source === undefined) return;
  const file = source.attributes.get('file');
  const content = childNamed(source, 'content')?.text;
  const select = source.attributes.get('select');
  // A source given only as an expression is what the expression makes.
  const isExpressionOnly = file === undefined && content === undefined && select !== undefined;
  return {
    file: file === undefined ? undefined : fileURI(directory, file),
    content: isExpressionOnly || file !== undefined ? undefined : (content ?? ''),
    expression: isExpressionOnly ? select : undefined,
    /** The expression that selects, within a document, what the run starts at. */
    select: isExpressionOnly ? undefined : select,
    /** Whether the document is read with XInclude processing. */
    xinclude: source.attributes.get('xinclude') === 'true',
  };
}

/** The collections an environment declares, by URI, `''` for the default one: their members' URIs, a fragment naming an element by its ID. */
function collectionsOf(environment: XmlElement, testSetURI: string): Record<string, string[]> {
  return Object.fromEntries(
    childrenNamed(environment, 'collection').map((collection) => {
      const uri = attribute(collection, 'uri');
      const members = childrenNamed(collection, 'source').map(
        (source) => new URL(attribute(source, 'file'), testSetURI).href
      );
      return [uri === '' ? uri : new URL(uri, testSetURI).href, members];
    })
  );
}

/** The function a test calls to start with, and the expressions of its arguments. */
function initialFunctionOf(test: XmlElement) {
  const functionElement = childNamed(test, 'initial-function');
  return (
    functionElement && {
      name: nameOf(functionElement) ?? '',
      args: childrenNamed(functionElement, 'param').map((param) => param.attributes.get('select') ?? '()'),
    }
  );
}

/** What tests need that the catalog does not say, beside the packages and XInclude sources it lists for them. */
const IMPLICIT_DEPENDENCIES: ImplicitDependencies = [
  { type: 'available_documents', value: 'http://www.w3.org/Consortium/mission.html', tests: /^unparsed-text-2003$/ },
  { type: 'languages_for_numbering', value: 'de', tests: /^number-2506$/ },
  // Their stylesheets are packages, with what only a package may hold.
  { type: 'feature', value: 'packages', tests: /^error-30[128]0a$/ },
  // Their stylesheets or sources take entities or attributes from a document type declaration.
  {
    type: 'feature',
    value: 'dtd',
    tests:
      /^(?:copy-120[12]|docbook-00[12]|include-0101|package-version-008|resolve-uri-0(?:16|21)|select-6101|use-when-0136)$/,
  },
  // Their stylesheets import a schema.
  {
    type: 'feature',
    value: 'schema_aware',
    tests: /^(?:(?:non-)?stream-10[789]|si-fork-(?:00\d|90[12])|si-map-00\d)$/,
  },
];

/** One test case, as the runner needs it. */
export type XsltTest = Readonly<ReturnType<typeof readTest>>;

/** One test, from its `test-case` element and the element of the environment it runs in. */
function readTest(common: SuiteTest, testCase: XmlElement, environment: XmlElement, directory: string) {
  const fileOf = (element: XmlElement) => fileURI(directory, attribute(element, 'file'));
  const test = childNamed(testCase, 'test') as XmlElement;
  const stylesheets = [test, environment].flatMap((element) => childrenNamed(element, 'stylesheet'));
  const packages = [environment, test].flatMap((element) => childrenNamed(element, 'package'));
  // A test whose stylesheet is a package names it as the principal package.
  const principal =
    stylesheets.find((each) => attribute(each, 'role') !== 'secondary') ??
    packages.find((each) => attribute(each, 'role') === 'principal');
  const mode = childNamed(test, 'initial-mode');
  const template = childNamed(test, 'initial-template');
  // Parameters given to the template or mode a run starts with; a test that names neither has none.
  const start = template ?? mode;
  const selected = mode?.attributes.get('select');
  const output = childNamed(test, 'output');
  const outputFile = output?.attributes.get('file') ?? DEFAULT_OUTPUT;
  const source = readSource(environment, directory);
  const initialFunction = initialFunctionOf(test);
  return {
    ...common,
    dependencies: [
      ...common.dependencies,
      ...(packages.length > 0 ? [{ type: 'feature', value: 'packages', satisfied: true }] : []),
      ...(source?.xinclude ? [{ type: 'feature', value: 'xinclude', satisfied: true }] : []),
    ],
    source,
    /** The stylesheet's URI; undefined when the source names it in an `xml-stylesheet` processing instruction. */
    stylesheet: principal && fileOf(principal),
    initialTemplate: nameOf(template),
    initialMode: nameOf(mode),
    /** The parameters given to the template the run starts with, and its tunnel parameters. */
    templateParams: paramsOf(start, 'tunnel', 'no'),
    tunnelParams: paramsOf(start, 'tunnel', 'yes'),
    /** Whether `xsl:assert` is checked; a test may ask for it not to be. */
    enableAssertions: !common.dependencies.some(({ type, satisfied }) => type === 'enable_assertions' && !satisfied),
    initialFunction,
    /** The expression, evaluated over the source, that selects what templates are first applied to in place of it. */
    selection: selected ?? source?.select,
    /** Whether the first item of the selection is the global context item, in place of the source. */
    selectsGlobalContext: selected === undefined && source?.select !== undefined,
    /** The base output URI, which the principal result is taken to be written to; undefined when the test asks for none. */
    baseOutputURI: outputFile === NO_OUTPUT ? undefined : fileURI(directory, outputFile),
    /** Whether the result is asserted about as the value the stylesheet gives, not as a tree made of it. */
    isRawResult: output?.attributes.get('tree') === 'no' || initialFunction !== undefined,
    /** The stylesheet's parameters: those set before it is compiled, and those set before it is run. */
    staticParams: paramsOf(test, 'static', 'yes'),
    params: paramsOf(test, 'static', 'no'),
    collections: collectionsOf(environment, common.testSetURI),
    /** The URIs of the library packages the test's stylesheet uses. */
    packages: packages.filter((each) => each !== principal).map((each) => fileOf(each)),
  };
}

/** An environment is read from its element as each test needs it. */
function readEnvironment(element: XmlElement): XmlElement {
  return element;
}

/** Test sets the suite's own catalog marks as very slow, which are left out. */
const SLOW_TEST_SETS = new Set(['unicode-90']);

/** Reads every test case of the suite unpacked at `root` but the very slow ones, in catalog order. */
export function readXslt30Tests(root: string): XsltTest[] {
  const format = { readEnvironment, readDependencies, implicitDependencies: IMPLICIT_DEPENDENCIES, readTest };
  return readCatalog(root, format, (testSet) => !SLOW_TEST_SETS.has(testSet));
}
