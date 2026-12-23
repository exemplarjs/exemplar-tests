/**
 * Prints a script's answer to the harness as one line of JSON on stdout. Anything the libraries print while the
 * answer is worked out goes to stderr instead, so that stdout holds the answer alone.
 */
export async function answer(task: () => Promise<unknown>): Promise<void> {
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = process.stderr.write.bind(process.stderr);
  write(`${JSON.stringify(await task())}\n`);
}
