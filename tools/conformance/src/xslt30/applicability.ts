import { type Claims, unmetNote } from '../claims.ts';
import type { Dependency } from '../test-sets/catalog.ts';
import type { XsltTest } from './catalog.ts';

/** The specification versions whose tests an XSLT 3.0 processor runs. */
const SPECS = new Set(['XSLT30', 'XSLT30+', 'XSLT20+', 'XSLT10+']);

/** Why the specifications a test is for rule it out, or undefined. */
function specExclusionReason(dependencies: readonly Dependency[]): string | undefined {
  const other = dependencies.find(
    ({ type, value }) => type === 'spec' && !value.split(/\s+/).some((spec) => SPECS.has(spec))
  );
  return other && `for ${other.value} only`;
}

/** What a dependency is about, as the claims and a note name it. */
function dependencyName({ type, value }: Dependency): string {
  return type === 'feature' ? value : `${type} ${value}`;
}

/** Whether a processor has what a dependency names; undefined for a choice its claims do not mention. */
function has({ type, value }: Dependency, { features, choices }: Claims): boolean | undefined {
  return (type === 'feature' ? features : choices[type])?.includes(value);
}

/**
 * What a test needs that a processor does not claim: each feature it lacks, and each choice the specification leaves
 * open that it makes otherwise. A choice the claims do not mention rules nothing out.
 */
export function unmetNotes({ dependencies }: XsltTest, claims: Claims): string[] {
  return dependencies
    .filter((dependency) => dependency.satisfied && has(dependency, claims) === false)
    .map((dependency) => unmetNote(claims, dependencyName(dependency)));
}

/** Why the suite rules a test out: for every XSLT 3.0 processor, or for one that has what the test is to be run without. */
export function exclusionReason({ dependencies }: XsltTest, claims: Claims): string | undefined {
  const unwanted = dependencies.find(
    (dependency) => !dependency.satisfied && has(dependency, claims) && !claims.configurable.includes(dependency.value)
  );
  return specExclusionReason(dependencies) ?? (unwanted && `for a processor without ${dependencyName(unwanted)}`);
}
