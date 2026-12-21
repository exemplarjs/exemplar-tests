import { type Adapter, type Input, WORKLOADS, type Workload, unsupported } from './adapter.ts';
import type { Counter } from './content.ts';
import { decode, installedVersion } from './decode.ts';
import { fileText } from './file-stream.ts';

/** How a library performs one workload; each step is what `Adapter` describes under the same name. */
export interface Task {
  prepare?(input: Input): unknown;
  run(input: Input, prepared: unknown): number | Promise<number>;
  build?(input: Input): unknown;
}

/** The workloads a library performs, each with how. */
export type Tasks = Readonly<Partial<Record<Workload, Task>>>;

/** An adapter that performs the workloads it is given tasks for, and throws on any other. */
export function adapterOf(library: Omit<Adapter, 'workloads' | 'prepare' | 'run' | 'build'>, tasks: Tasks): Adapter {
  return {
    ...library,
    workloads: WORKLOADS.filter((workload) => workload in tasks),
    prepare: (workload, input) => tasks[workload]?.prepare?.(input),
    run(workload, input, prepared) {
      const task = tasks[workload];
      if (task === undefined) throw unsupported(library.name, workload);
      return task.run(input, prepared);
    },
    build: (input, workload) => tasks[workload]?.build?.(input),
  };
}

/** An adapter for an npm library, named and versioned as its package, with anything it has besides its parser and tasks. */
export function packageAdapter(
  name: string,
  parse: Adapter['parse'],
  tasks: Tasks,
  rest: Pick<Adapter, 'checkOptions' | 'nativeMemory'> = {}
): Adapter {
  return adapterOf({ name, version: installedVersion(name), parse, ...rest }, tasks);
}

/** The task of a tree workload: `build` makes the library's tree, and `count` gives what the timed run counts of it. */
export function treeTask<Tree>(build: (input: Input) => Tree, count: (tree: Tree) => number | Promise<number>): Task {
  return { build, run: (input) => count(build(input)) };
}

/**
 * The reading workloads of a push parser that takes strings: `createCounter` makes a parser that counts what it reads,
 * `parse` gives it a whole document, and `end` tells it that a stream has no more chunks.
 */
export function pushTasks<Parser extends { write(chunk: string): unknown }>(
  createCounter: () => Counter<Parser>,
  parse: (parser: Parser, text: string) => void,
  end: (parser: Parser) => void
): Tasks {
  const read: Task = {
    run(input) {
      const { parser, total } = createCounter();
      parse(parser, decode(input.bytes));
      return total();
    },
  };
  const stream: Task = {
    async run(input) {
      const { parser, total } = createCounter();
      for await (const text of fileText(input.path)) parser.write(text);
      end(parser);
      return total();
    },
  };
  return { read, small: read, stream };
}
