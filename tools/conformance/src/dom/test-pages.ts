import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { DOMImplementation, DOMImplementationRegistry, DocumentBuilder } from '@exemplarjs/dom';
import { sourceOf } from '@exemplarjs/test-common';
import { dtdValidator } from '@exemplarjs/validation';
import { byCodeUnit } from '@exemplarjs/xml/internal';
import { factoryBelow } from '../factory.ts';

/** One test page of the DOM Conformance Test Suite. */
export interface DomTest {
  /** The level and module directory, such as `level1/core`. */
  readonly module: string;
  readonly name: string;
  readonly path: string;
}

/** Why a DOM test did not pass: it failed for a reason, or was skipped as it needs a builder attribute the platform cannot set. */
export type DomProblem = { readonly reason: string } | { readonly skipped: string };

/** The modules the runner covers. */
const DOM_MODULES = ['level1/core', 'level2/core', 'level3/core'] as const;

/** Pages in a module directory that are not tests. */
const NON_TEST_PAGES = new Set(['alltests.html', 'index.html']);

/** Lists the test pages of the suite, below the directory it was fetched to. */
export function readDomTests(root: string): DomTest[] {
  return DOM_MODULES.flatMap((module) =>
    readdirSync(path.join(root, module))
      .filter((file) => file.endsWith('.html') && !NON_TEST_PAGES.has(file))
      .toSorted(byCodeUnit)
      .map((file) => ({ module, name: file.slice(0, -'.html'.length), path: path.join(root, module, file) }))
  );
}

/** The implementation attributes, defaulted as the suite's own configuration defaults them. */
const DEFAULTS = {
  validating: false,
  expandEntityReferences: false,
  coalescing: false,
  ignoringElementContentWhitespace: false,
  namespaceAware: false,
  ignoringComments: false,
};

/** Builder attributes by name, each on or off: those above, and any other a platform has. */
export type Attributes = typeof DEFAULTS & Record<string, boolean>;

/** The attributes a builder that implements the suite's configuration can set. */
export const BUILDER_ATTRIBUTES: ReadonlySet<string> = new Set(Object.keys(DEFAULTS));

/** What the runner asks of a platform's DOM implementation; the tests ask the rest. */
export interface TestImplementation {
  hasFeature(feature: string, version: string): boolean;
}

/** A DOM implementation the suite runs on. */
export interface DomPlatform {
  readonly name: string;
  /** The builder attributes it can set to other values than their defaults, such as `validating` or `schemaValidating`. */
  readonly attributes: ReadonlySet<string>;
  /** Its own defaults, where the suite's loaders differ from each other. */
  readonly defaults?: Partial<typeof DEFAULTS>;
  /** What the platform puts in a test page's scope, such as its implementation registry. */
  globals(): Record<string, unknown>;
  /** The DOM implementation of a builder with the attributes the test set. */
  implementation(attributes: Attributes): TestImplementation;
  /** Parses a file of the suite afresh, with the attributes the test set. */
  load(file: string, attributes: Attributes): unknown;
  /** Called when a test ends; throws what stopped the platform, if it stopped, whatever the test made of that. */
  afterTest?(): void;
}

/** What the suite expects `getAttribute` to give for a missing attribute: DOM Level 3's empty string. */
const missingAttribute = 'empty';

const exemplarImplementation = new DOMImplementation({ missingAttribute });

/** exemplar's DOM as a platform. */
export const EXEMPLAR_PLATFORM: DomPlatform = {
  name: 'exemplar',
  attributes: BUILDER_ATTRIBUTES,
  globals: () => ({ DOMException, DOMImplementationRegistry }),
  implementation: () => exemplarImplementation,
  load: (file, { validating, expandEntityReferences, namespaceAware, coalescing, ...builderOptions }) => {
    const factory = factoryBelow(path.dirname(file), {
      namespaceAware,
      coalescing,
      replaceEntityReferences: expandEntityReferences,
      ...(validating && { validator: dtdValidator() }),
    });
    return new DocumentBuilder(factory, { ...builderOptions, missingAttribute }).parse(sourceOf(file));
  },
};

/** Attributes every ECMAScript implementation has, which a test may only set to the value they have. */
const CONSTANT_ATTRIBUTES: Readonly<Record<string, boolean>> = { signed: true, hasNullString: true };

/** The test builder DOMTestCase.js calls: it keeps the attributes a test sets, and leaves parsing to the platform. */
function testBuilder(platform: DomPlatform, filesDirectory: string, isLevel3: boolean) {
  // Level 3 runs through an LSParser, whose defaults are namespace-aware.
  const attributes: Attributes = { ...DEFAULTS, ...platform.defaults, namespaceAware: isLevel3 };
  /** Whether an attribute can have a value; setting it to the value it has asks nothing of the platform. */
  const canSet = (name: string, value: boolean): boolean =>
    (CONSTANT_ATTRIBUTES[name] ?? attributes[name]) === value || platform.attributes.has(name);
  return {
    contentType: 'text/xml',
    /** Why the test cannot run, which its page sets too. */
    initializationError: null as unknown,
    skipIncompatibleTests: true,
    getImplementation: () => platform.implementation(attributes),
    hasFeature: (feature: string, version: string) => platform.implementation(attributes).hasFeature(feature, version),
    getImplementationAttribute: (name: string) => CONSTANT_ATTRIBUTES[name] ?? attributes[name] ?? false,
    setImplementationAttribute(name: string, value: boolean) {
      if (!canSet(name, value)) this.initializationError = name;
      // A constant attribute is not the platform's to be told.
      else if (CONSTANT_ATTRIBUTES[name] === undefined) attributes[name] = value;
    },
    preload: () => 1,
    load: (_frame: unknown, _name: string, url: string) =>
      platform.load(path.join(filesDirectory, `${url}.xml`), attributes),
  };
}

/** The suite's scripts, compiled once each. */
const scripts = new Map<string, vm.Script>();

function script(file: string): vm.Script {
  return scripts.getOrInsertComputed(file, () => new vm.Script(readFileSync(file, 'utf8'), { filename: file }));
}

/** The test's own script: the page's inline script element. */
function inlineScript(page: string): string {
  const html = readFileSync(page, 'utf8');
  const found = /<script type="text\/javascript">([\s\S]*?)<\/script>/.exec(html);
  if (found?.[1] === undefined) throw new Error(`${page} has no inline script`);
  return found[1];
}

/** A value from the test's realm as text. */
function toText(value: unknown): string {
  return typeof value === 'string' ? value : (JSON.stringify(value) ?? '');
}

/** What a test function threw, as a reason. */
function describe(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  if (typeof error === 'object' && error !== null) {
    const { jsUnitMessage, comment, name, message } = error as Record<string, unknown>;
    if (jsUnitMessage !== undefined) return `${toText(comment ?? '')} ${toText(jsUnitMessage)}`.trim();
    if (name !== undefined) return `${toText(name)}: ${toText(message ?? '')}`;
  }
  return toText(error);
}

/** Runs one test page in a context of its own with jsUnit, its level's DOMTestCase.js and a platform's builder. */
export function runDomTest(root: string, test: DomTest, platform: DomPlatform): DomProblem | undefined {
  try {
    return runPage(root, test, platform);
  } catch (error) {
    // A page whose own script does not parse.
    return { reason: String(error) };
  } finally {
    platform.afterTest?.();
  }
}

/** Runs a test page's functions in turn; the first that throws fails the test. */
function runPage(root: string, test: DomTest, platform: DomPlatform): DomProblem | undefined {
  const directory = path.dirname(test.path);
  const builder = testBuilder(platform, path.join(directory, 'files'), test.module.startsWith('level3'));
  const context = vm.createContext({
    location: { href: pathToFileURL(test.path).href },
    navigator: { userAgent: platform.name },
    addEventListener: () => {},
    alert: () => {},
    info: () => {},
    warn: () => {},
    debug: () => {},
    ...platform.globals(),
  });
  // The page is its own window and top frame.
  context['window'] = context;
  context['top'] = context;
  script(path.join(root, 'jsunit/app/jsUnitCore.js')).runInContext(context);
  script(path.join(directory, 'DOMTestCase.js')).runInContext(context);
  context['createConfiguredBuilder'] = () => builder;
  // eslint-disable-next-line code-eval -- the W3C suite's own scripts
  vm.runInContext(inlineScript(test.path), context, { filename: test.path });
  const setUp = `(function () { setUpPage(); return exposeTestFunctionNames().map(function (name) { return this[name]; }, this); })`;
  // eslint-disable-next-line code-eval -- the W3C suite's own scripts
  const run = vm.runInContext(setUp, context) as () => (() => void)[];
  let step = 'setUpPage: ';
  try {
    const tests = run();
    if (builder.initializationError !== null) return { skipped: toText(builder.initializationError) };
    step = '';
    for (const each of tests) each.call(context);
    return undefined;
  } catch (error) {
    return { reason: `${step}${describe(error)}` };
  }
}
