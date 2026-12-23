import { pathToFileURL } from 'node:url';
import { type Claims, unmetNote } from '../claims.ts';
import type { Dependency } from '../test-sets/catalog.ts';
import type { Qt3Test } from './catalog.ts';

/** The XPath version the runner tests, as QT3 spec dependencies number it. */
const XPATH_VERSION = 31;

/** The feature a test whose documents must be schema-validated needs, as QT3 names it. */
const SCHEMA_VALIDATION = 'feature:schemaValidation';

/** Whether one token of a spec dependency, such as `XP30+` or `XQ31`, includes XPath 3.1. */
function includesXPath31(token: string): boolean {
  const match = /^XP(\d\d)(\+?)$/.exec(token);
  if (match === null) return false;
  const version = Number(match[1]);
  return match[2] === '+' ? version <= XPATH_VERSION : version === XPATH_VERSION;
}

/** Whether an XPath 3.1 processor with these features is one a dependency asks for. */
export function isMet({ type, value, satisfied }: Dependency, features: readonly string[]): boolean {
  const tokens = value.split(/\s+/);
  // Every runtime the libraries run on has a later Unicode than any version QT3 names.
  if (type === 'unicode-version') return satisfied;
  const has = type === 'spec' ? includesXPath31 : (token: string) => features.includes(`${type}:${token}`);
  return tokens.some((token) => has(token)) === satisfied;
}

/**
 * Why the suite rules a test out for every XPath 3.1 processor, or undefined: it is for XQuery
 * or for another version of XPath.
 */
export function specExclusionReason(dependencies: readonly Dependency[]): string | undefined {
  const other = dependencies.find((dependency) => dependency.type === 'spec' && !isMet(dependency, []));
  if (other === undefined) return undefined;
  return other.satisfied ? 'XQuery or another XPath version only' : 'not for XPath 3.1';
}

/** What a dependency is about, as the claims and a note name it. */
function dependencyName({ type, value }: Dependency): string {
  return `${type}:${value.split(/\s+/)[0]}`;
}

/** Why the suite rules a test out: for every XPath 3.1 processor, or for one that has what the test is to be run without. */
export function exclusionReason({ dependencies }: Qt3Test, { features }: Claims): string | undefined {
  const unwanted = dependencies.find((dependency) => !dependency.satisfied && !isMet(dependency, features));
  return specExclusionReason(dependencies) ?? (unwanted && `for a processor without ${dependencyName(unwanted)}`);
}

/** What a test needs that a processor does not claim: each dependency it does not meet, with the reason the claims give. */
export function unmetNotes({ dependencies, environment }: Qt3Test, claims: Claims): string[] {
  const notes = dependencies
    .filter((dependency) => dependency.type !== 'spec' && dependency.satisfied && !isMet(dependency, claims.features))
    .map((dependency) => unmetNote(claims, dependencyName(dependency)));
  const isValidated = environment.sources.some(({ validation }) => validation === 'strict' || validation === 'lax');
  if (isValidated && !claims.features.includes(SCHEMA_VALIDATION)) notes.push(unmetNote(claims, SCHEMA_VALIDATION));
  return notes;
}

/** The collation the suite defines for itself, which no processor has. */
const SUITE_COLLATION = 'qt-fots-catalog/collation/caseblind';

/**
 * Why the runner cannot set up a test's environment through an XPath adapter, or undefined when it
 * can: declarations the adapter does not set up, a collation of the suite's own, or, for an adapter
 * that reads no resources, what the test reads by a URI other than its file's.
 */
export function notRunReason(
  { environment, expression, testSetURI }: Pick<Qt3Test, 'environment' | 'expression' | 'testSetURI'>,
  capabilities: ReadonlySet<string>
): string | undefined {
  const { sources, resources, collections } = environment;
  const unsupported = environment.otherDeclarations.filter((name) => !capabilities.has(name));
  if (unsupported.length > 0) return `environment declares ${unsupported.join(', ')}`;
  // The test's own text and its variables' expressions are where a URI it reads would be written.
  const text = [expression, ...environment.bindings].join('\n');
  if (environment.hasDefaultCollation || text.includes(SUITE_COLLATION)) return 'environment declares collation';
  if (capabilities.has('resource')) return undefined;
  /** Whether the test names a URI: as its base, or by its last segment, as it may be written relative to the base. */
  const isNamed = (uri: string) =>
    uri === environment.staticBaseURI || text.includes(uri === '' ? 'collection' : uri.slice(uri.lastIndexOf('/') + 1));
  if (resources.some(({ uri }) => isNamed(uri))) return 'reads a text resource by URI';
  if (collections.some(({ uri }) => isNamed(uri))) return 'reads a collection';
  const isRead = sources.some(({ role, uri, file }) => {
    if (uri === undefined) return role === undefined;
    const isOwn = URL.parse(uri, testSetURI)?.href === pathToFileURL(file).href;
    return !isOwn && (role === undefined || isNamed(uri));
  });
  return isRead ? 'reads a document by URI' : undefined;
}
