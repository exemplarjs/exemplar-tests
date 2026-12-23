import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

/** Each package's integration tests, in `test/integration/`; the browser tests have a configuration of their own. */
const INTEGRATION_TESTS = ['test/integration/**/*.test.ts'];

/** The adapters' sources rather than their build, so that coverage sees what every package's tests reach in them. */
const ADAPTER_SOURCE_ALIASES = {
  resolve: {
    alias: [
      {
        find: /^@exemplarjs\/adapters$/,
        replacement: fileURLToPath(new URL('tools/adapters/src/index.ts', import.meta.url)),
      },
      {
        find: /^@exemplarjs\/adapters\/exemplar-outcome$/,
        replacement: fileURLToPath(new URL('tools/adapters/src/exemplar-outcome.ts', import.meta.url)),
      },
    ],
  },
};

/** Where a package's tests keep the results and reports its runs write, apart from the real ones. */
function reportsOf(name: string): string {
  return fileURLToPath(new URL(`.vitest/reports/${name}`, import.meta.url));
}

/** Each package's integration tests as a project of its own, with one coverage report across every package's sources. */
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'common', root: 'tools/common', include: INTEGRATION_TESTS } },
      { test: { name: 'adapters', root: 'tools/adapters', include: INTEGRATION_TESTS } },
      {
        ...ADAPTER_SOURCE_ALIASES,
        test: {
          name: 'conformance',
          root: 'tools/conformance',
          include: INTEGRATION_TESTS,
          exclude: [...configDefaults.exclude, 'test/integration/browser/**'],
          env: { CONFORMANCE_REPORTS: reportsOf('conformance') },
          // Suites missing from data/conformance, such as the XML suite, are fetched once, before the test files start.
          globalSetup: [fileURLToPath(new URL('tools/conformance/test/helpers/global-setup.ts', import.meta.url))],
        },
      },
      {
        ...ADAPTER_SOURCE_ALIASES,
        test: {
          name: 'bench',
          root: 'tools/bench',
          include: INTEGRATION_TESTS,
          // As the bench's workers run, so that memory is measured after collecting garbage.
          execArgv: ['--expose-gc'],
          // Apart from the conformance project's, which its tests clear while these run.
          env: { BENCH_REPORTS: reportsOf('bench'), CONFORMANCE_REPORTS: reportsOf('bench-conformance') },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'json-summary', 'html'],
      reportOnFailure: true,
      // Matched below each project's root, so every package's sources, whichever project's tests reach them.
      include: ['**/src/**/*.ts'],
      thresholds: { statements: 80, branches: 70, functions: 80, lines: 80 },
    },
  },
});
