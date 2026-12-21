import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { suiteRoot } from '../../../src/suites.ts';
import { type XmltsTest, readXmltsTests } from '../../../src/xmlts/catalog.ts';
import { applies } from '../../../src/xmlts/verdict.ts';

let tests: XmltsTest[] = [];

beforeAll(async () => {
  tests = readXmltsTests(await suiteRoot('xmlts'));
}, 120_000);

describe('the XML suite catalog', () => {
  it('holds the entries testing.md counts', () => {
    const byType = Object.groupBy(tests, (test) => test.type);
    expect(tests).toHaveLength(2585);
    expect(byType.valid).toHaveLength(812);
    expect(byType.invalid).toHaveLength(242);
    expect(byType['not-wf']).toHaveLength(1498);
    expect(byType.error).toHaveLength(33);
    expect(tests.filter((test) => test.expectedOutput !== undefined)).toHaveLength(432);
    expect(tests.filter((test) => applies(test))).toHaveLength(2272);
  });

  it('corrects the entries that are wrong of their documents, and no others', () => {
    const corrected = (id: string) => tests.find((test) => test.id === id);
    expect(corrected('ibm-invalid-P41-ibm41i02.xml')).toMatchObject({ sections: '3.3.2', entities: 'none' });
    expect(corrected('ibm-1-1-not-wf-P77-ibm77n14.xml')).toMatchObject({ sections: '4.3.4', entities: 'parameter' });
    expect(corrected('ibm-1-1-not-wf-P77-ibm77n16.xml')).toMatchObject({ sections: '4.3.4', entities: 'general' });
  });

  it('resolves every test against its own catalog file', () => {
    expect(tests.filter((test) => !existsSync(test.path)).map((test) => test.id)).toEqual([]);
  });
});
