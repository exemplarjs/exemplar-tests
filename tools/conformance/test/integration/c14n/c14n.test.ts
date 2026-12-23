import { describe, expect, it } from 'vitest';
import { tabulate } from '../../../src/report/differences.ts';
import { technologyOf } from '../../../src/technologies.ts';
import { SUITE_TIMEOUT, collectResults } from '../../helpers/records.ts';

/** Documents with a DTD, character references and attribute defaults, which each method writes differently. */
const DOCUMENTS = ['valid-sa-001', 'valid-sa-068', 'valid-sa-076'];

describe('Canonical XML, as exemplar and libxml2 write it', () => {
  it(
    'agrees on each document by each method, leaving no difference to triage',
    async () => {
      const c14n = technologyOf('c14n');
      const results = [
        await collectResults('c14n', 'exemplar', DOCUMENTS),
        await collectResults('c14n', 'libxml2', DOCUMENTS),
      ];
      const rows = tabulate(c14n, results);
      expect(rows).toHaveLength(DOCUMENTS.length * Object.keys(c14n.categories).length);
      expect(rows.filter((row) => row.difference?.status === 'triage')).toEqual([]);
    },
    SUITE_TIMEOUT
  );
});
