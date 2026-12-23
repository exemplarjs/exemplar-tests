import { ADAPTER_FACTORIES, type Adapter, loadExemplarAdapterFactory } from '@exemplarjs/adapters';

/** The name a baseline checkout's exemplar is timed under. */
const BASELINE_NAME = 'exemplar@main';

/** A built checkout of `main`, whose exemplar is timed beside the change as `exemplar@main`. */
const BASELINE_CHECKOUT = process.env['EXEMPLAR_BASELINE'];
const baseline =
  BASELINE_CHECKOUT === undefined
    ? {}
    : { [BASELINE_NAME]: await loadExemplarAdapterFactory(BASELINE_CHECKOUT, BASELINE_NAME, 'main') };

/** How each library's adapter is made, by name, with the baseline when there is one. */
const FACTORIES: Readonly<Record<string, () => Adapter>> = { ...ADAPTER_FACTORIES, ...baseline };

/** A new adapter for a library, for a pass that shares nothing with an earlier one. */
export function createAdapter(name: string): Adapter {
  const create = FACTORIES[name];
  if (!create) throw new Error(`Unknown library ${name}; choose from ${Object.keys(FACTORIES).join(', ')}`);
  return create();
}

/** The libraries the benchmarks can time, by name, made once for their names, versions and workloads. */
export const LIBRARIES: Readonly<Record<string, Adapter>> = Object.fromEntries(
  Object.keys(FACTORIES).map((name) => [name, createAdapter(name)])
);

/** Returns a library's adapter by name; throws for one that is unknown. */
export function getAdapter(name: string): Adapter {
  return LIBRARIES[name] ?? createAdapter(name);
}
