import type { TestProject } from 'vitest/node';
import { filesBelow } from '@exemplarjs/test-common';
import { type Reasons, readExpectedFailures } from '../../src/ratchet.ts';
import { suiteRoot } from '../../src/suites.ts';
import { type XmltsTest, readXmltsTests } from '../../src/xmlts/catalog.ts';

/** What the browser tests are given: the suite's catalog, its files, and the expected failures. */
export interface BrowserSuite {
  readonly root: string;
  readonly tests: readonly XmltsTest[];
  /** Every file below the root, relative to it. */
  readonly files: readonly string[];
  readonly expectedFailures: Reasons;
}

declare module 'vitest' {
  export interface ProvidedContext {
    xmlts: BrowserSuite;
  }
}

/** Reads the catalog in Node and gives it to the tests that run in the browsers. */
export default async function setup(project: TestProject): Promise<void> {
  const root = await suiteRoot('xmlts');
  project.provide('xmlts', {
    root,
    tests: readXmltsTests(root),
    files: filesBelow(root),
    expectedFailures: readExpectedFailures(),
  });
}
