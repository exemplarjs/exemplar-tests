/** Numbers whose meaning is the same wherever they are used. */

export const MILLISECONDS_PER_SECOND = 1000;
export const NANOSECONDS_PER_MILLISECOND = 1e6;

/** A megabyte, as the reports count input: a million bytes. */
export const BYTES_PER_MB = 1e6;

/** A kibibyte, as `process.resourceUsage()` counts memory, and a gibibyte. */
export const BYTES_PER_KIB = 1024;
export const BYTES_PER_GIB = 1_073_741_824;

/** The limits every processor reads documents under, where it has them: exemplar, the JDK and fast-xml-parser stop at 100 elements deep by default. */
export const LIMITS = { elementDepth: 10_000 } as const;

/** A share as a percentage. */
export const PERCENT = 100;

/** Where a command's own arguments start in `process.argv`, after the runtime and the script. */
const FIRST_ARGUMENT = 2;

/** The arguments a command line was given. */
export function commandArguments(): string[] {
  return process.argv.slice(FIRST_ARGUMENT);
}

/** What a thrown value says: an error's message, or anything else as text. */
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The sum of some numbers. */
export function sum(numbers: readonly number[]): number {
  return numbers.reduce((total, each) => total + each, 0);
}
