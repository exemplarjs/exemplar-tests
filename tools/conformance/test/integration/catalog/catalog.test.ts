import { describe, expect, it } from 'vitest';
import { javaVersion } from '@exemplarjs/test-common';
import { suite } from '../../../src/catalog/collect.ts';
import { readKnownDifferences } from '../../../src/ratchet.ts';
import { tabulate } from '../../../src/report/differences.ts';
import { collectSuite } from '../../../src/suite.ts';
import { technologyOf } from '../../../src/technologies.ts';

describe.runIf(javaVersion() !== '0')('exemplar against javax.xml.catalog', () => {
  it('agrees on every lookup but the known differences, each of which still differs', async () => {
    const results = await Promise.all(
      ['exemplar', 'jdk'].map(async (processor) => {
        const records = await collectSuite(suite, processor);
        return { technology: 'catalog', processor, title: processor, version: '', records };
      })
    );
    const differing = tabulate(technologyOf('catalog'), results).filter((row) => row.difference !== undefined);
    const listed = Object.keys(readKnownDifferences()).filter((key) => key.startsWith('jdk/catalog/'));
    expect(differing.map((row) => `jdk/catalog/${row.name}`).toSorted()).toEqual(listed.toSorted());
  }, 60_000);
});
