import type { Outcome } from '@exemplarjs/adapters';

/** What must agree however a document is read: the verdict, the output, and a rejection's code and location. */
export function summaryOf(outcome: Outcome): string {
  if (outcome.accepted) return `accepted ${outcome.canonical}`;
  return `rejected ${outcome.code} at ${outcome.line}:${outcome.column}`;
}
