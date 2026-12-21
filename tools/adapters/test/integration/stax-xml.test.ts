import { describe, expect, it } from 'vitest';
import { staxXmlAdapter } from '../../src/stax-xml.ts';

describe('the stax-xml adapter', () => {
  it('passes the declared encoding to the parser under its check options, as the timed workloads do', async () => {
    const bytes = Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><p>café</p>', 'latin1');
    const source = { bytes, systemId: 'file:///cafe.xml' };
    const outcome = await staxXmlAdapter.parse(source, 'standalone', 'first', staxXmlAdapter.checkOptions);
    expect(outcome).toMatchObject({ accepted: true, canonical: '<p>café</p>' });
  });
});
