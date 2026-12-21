/** Runs tasks with at most `limit` in flight, keeping their order. */
export async function invokeAll<T>(tasks: readonly (() => Promise<T>)[], limit: number): Promise<T[]> {
  const results: T[] = Array.from({ length: tasks.length });
  // The workers take their tasks from one shared queue, so each task is run once.
  const queue = tasks.entries();
  const worker = async (): Promise<void> => {
    // eslint-disable-next-line no-await-in-loop -- each worker runs its tasks in turn; the workers run together
    for (const [index, task] of queue) results[index] = await task();
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}
