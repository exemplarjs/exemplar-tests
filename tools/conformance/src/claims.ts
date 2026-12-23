import { readJson } from '@exemplarjs/test-common';
import { PACKAGE } from './paths.ts';

/** One processor's entry: where its claims come from, or the processor whose claims it extends, and its claims by suite. */
type ProcessorEntry = { readonly source?: string; readonly extends?: string } & Readonly<Record<string, unknown>>;

/** What a processor is taken to support on one suite, by the names the suite's catalog gives. */
export interface Claims {
  /** The features it has. */
  readonly features: readonly string[];
  /** What it does where the specification leaves a choice, by the choice's name; a choice not listed rules nothing out. */
  readonly choices: Readonly<Record<string, readonly string[]>>;
  /** The features it can be run with or without, as a test asks. */
  readonly configurable: readonly string[];
  /** For an XML parser: the edition of XML 1.0 it implements. */
  readonly edition: string;
  /** For a parser: the configurations it can be run under. */
  readonly configurations: readonly string[];
  /** Why it lacks a feature, by feature, for the features worth explaining. */
  readonly not: Readonly<Record<string, string>>;
  /** The claims taken on trust: not yet checked against the vendor's documentation. */
  readonly unconfirmed: readonly string[];
  /** Where the claims come from. */
  readonly source: string;
}

const claimedFeatures = readJson<Readonly<Record<string, ProcessorEntry>>>(PACKAGE, 'claimed-features.json');

/** A processor's entry, with what it extends from another processor's. */
function entryOf(processor: string): ProcessorEntry {
  const entry = claimedFeatures[processor];
  if (entry === undefined) throw new Error(`claimed-features.json has no entry for ${processor}`);
  if (entry.extends === undefined) return entry;
  const { extends: base, ...own } = entry;
  return { ...entryOf(base), ...own };
}

/** What a processor claims on a suite; nothing at all when its entry does not mention the suite. */
export function claimsOf(processor: string, suite: string): Claims {
  const entry = entryOf(processor);
  return {
    features: [],
    choices: {},
    configurable: [],
    edition: '5',
    configurations: [],
    not: {},
    unconfirmed: [],
    source: entry.source ?? '',
    ...(entry[suite] as Partial<Claims>),
  };
}

/** Notes for the features a processor does not claim, of those a test needs. */
export function unmetNotes(claims: Claims, features: readonly string[]): string[] {
  return features.filter((feature) => !claims.features.includes(feature)).map((feature) => unmetNote(claims, feature));
}

/** A dependency a test declares that a processor does not meet, with the reason the claims give when they give one. */
export function unmetNote(claims: Claims, feature: string): string {
  const reason = claims.not[feature];
  return reason === undefined ? `needs ${feature}` : `needs ${feature}: ${reason}`;
}
