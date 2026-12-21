import path from 'node:path';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { DATA } from './src/paths.ts';
import { suiteRoot } from './src/suites.ts';

// Fetched before the server starts, which lists the files it serves once.
await suiteRoot('xmlts');

/** The XML suite in Chromium, Firefox and WebKit. */
export default defineConfig({
  // The suites' files, served as they are, by their paths below the folder.
  publicDir: path.join(DATA, 'xmlts'),
  test: {
    include: ['test/integration/browser/**/*.test.ts'],
    globalSetup: ['test/helpers/browser-setup.ts'],
    // The setup reads the catalog with the adapters, which Node loads itself, as they use import.meta.resolve.
    server: { deps: { external: [/tools\/adapters/] } },
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }, { browser: 'firefox' }, { browser: 'webkit' }],
    },
  },
});
