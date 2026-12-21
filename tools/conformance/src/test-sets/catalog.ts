/** Reads the catalogs of the suites made of test sets, QT3 and XSLT 3.0, which share one shape. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  type XmlElement,
  EMPTY_ELEMENT,
  attribute,
  childNamed,
  childrenNamed,
  readXmlElement,
} from '../xml-element.ts';

/** A requirement a test or its test set places on the processor. */
export interface Dependency {
  /** What it is about: the specification, a feature, or a choice the specification leaves to the processor. */
  readonly type: string;
  readonly value: string;
  /** False when the test is for processors that do not meet the requirement. */
  readonly satisfied: boolean;
}

/** What the runner needs of a test of either suite; a plain object, so that it can be handed to a worker. */
export interface SuiteTest {
  readonly name: string;
  readonly testSet: string;
  /** The folder of test sets it is in, such as `fn`. */
  readonly category: string;
  /** The test set file's URI, which what the test names is resolved against. */
  readonly testSetURI: string;
  /** The test set's dependencies, then the test case's own. */
  readonly dependencies: readonly Dependency[];
  /** The assertion in the `result` element. */
  readonly result: XmlElement;
}

/** Where the report lists a test, as every suite made of test sets says. */
export function entry({ category, testSet, name }: SuiteTest) {
  return { category, group: testSet, name };
}

/** Dependencies a catalog leaves out, each on a feature or choice, with the tests that have it. */
export type ImplicitDependencies = readonly (Pick<Dependency, 'type' | 'value'> & { readonly tests: RegExp })[];

/** What sets one suite's catalog apart from the other's. */
export interface CatalogFormat<Environment, Test> {
  /** An environment, its files resolved against the directory of the file that declares it. */
  readEnvironment(element: XmlElement, directory: string): Environment;
  /** The dependencies a test set or a test case states. */
  readDependencies(element: XmlElement): Dependency[];
  /** What tests need that the suite's catalog does not say. */
  readonly implicitDependencies: ImplicitDependencies;
  /** A whole test, from its `test-case` element, the environment it runs in and its test set's directory. */
  readTest(common: SuiteTest, testCase: XmlElement, environment: Environment, directory: string): Test;
}

/** An element with every namespace in scope on it and on each element in it, not only those each declares itself. */
function withInScopeNamespaces(element: XmlElement, inherited: ReadonlyMap<string, string> = new Map()): XmlElement {
  const namespaces = element.namespaces.size === 0 ? inherited : new Map([...inherited, ...element.namespaces]);
  return {
    ...element,
    namespaces,
    children: element.children.map((child) => withInScopeNamespaces(child, namespaces)),
  };
}

/** A name as `Q{uri}local`, its prefix resolved where it is written; one without a prefix, or with one not declared, as it is. */
export function expandedName(element: XmlElement, name: string): string {
  const [prefix = '', local] = name.startsWith('Q{') ? [] : name.split(':');
  const uri = local === undefined ? undefined : element.namespaces.get(prefix);
  return uri === undefined ? name : `Q{${uri}}${local}`;
}

/** The text an element holds, or that of the file it names, by a path relative to the test set's, without a byte order mark. */
export function readText(element: XmlElement, testSetURI: string, encoding: BufferEncoding = 'utf8'): string {
  const file = element.attributes.get('file');
  return file === undefined ? element.text : readFileSync(new URL(file, testSetURI), encoding).replace(/^\uFEFF/, '');
}

/** Reads every test of the suite unpacked at `root`, or of the test sets that `includes` names, in catalog order. */
export function readCatalog<Environment, Test>(
  root: string,
  format: CatalogFormat<Environment, Test>,
  includes: (testSet: string) => boolean = () => true
): Test[] {
  /** The named environments an element declares. */
  const environmentsOf = (element: XmlElement, directory: string) =>
    new Map(
      childrenNamed(element, 'environment').map((each) => [
        each.attributes.get('name'),
        format.readEnvironment(each, directory),
      ])
    );
  const catalog = readXmlElement(path.join(root, 'catalog.xml'));
  const shared = environmentsOf(catalog, root);
  const readTestSet = (reference: XmlElement): Test[] => {
    const testSet = attribute(reference, 'name');
    const file = path.join(root, attribute(reference, 'file'));
    const directory = path.dirname(file);
    const set = withInScopeNamespaces(readXmlElement(file));
    const environments = new Map([...shared, ...environmentsOf(set, directory)]);
    const setDependencies = format.readDependencies(set);
    return childrenNamed(set, 'test-case').map((testCase) => {
      const declared = childNamed(testCase, 'environment') ?? EMPTY_ELEMENT;
      const named = declared.attributes.get('ref');
      const environment = named === undefined ? format.readEnvironment(declared, directory) : environments.get(named);
      if (environment === undefined) throw new Error(`Environment ${named} is not declared`);
      const name = attribute(testCase, 'name');
      const implicit = format.implicitDependencies.filter(({ tests }) => tests.test(name));
      const dependencies = [
        ...setDependencies,
        ...format.readDependencies(testCase),
        ...implicit.map(({ type, value }) => ({ type, value, satisfied: true })),
      ];
      const common: SuiteTest = {
        name,
        testSet,
        category:
          attribute(reference, 'file')
            .replace(/^tests\//, '')
            .split('/')[0] ?? '',
        testSetURI: pathToFileURL(file).href,
        dependencies,
        result: childNamed(testCase, 'result')?.children[0] ?? EMPTY_ELEMENT,
      };
      return format.readTest(common, testCase, environment, directory);
    });
  };
  return childrenNamed(catalog, 'test-set')
    .filter((reference) => includes(attribute(reference, 'name')))
    .flatMap((reference) => readTestSet(reference));
}
