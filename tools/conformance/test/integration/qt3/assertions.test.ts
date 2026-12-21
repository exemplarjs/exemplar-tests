import { describe, expect, it } from 'vitest';
import { JUDGES } from '../../../src/qt3/assertions.ts';
import { EMPTY_ELEMENT } from '../../../src/xml-element.ts';

describe('assert-xml', () => {
  /** How a result written as XML compares with an `assert-xml` element's text. */
  const markOf = (expected: string, actual: string) =>
    JUDGES['assert-xml']?.(
      { ...EMPTY_ELEMENT, text: expected },
      { check: () => false, stringValue: () => '', adaptive: () => '', xml: () => actual },
      { testSetURI: 'file:///suite/fn/s.xml' }
    ).mark;

  it('ignores the whitespace that lays out the expected XML in the catalog', () => {
    const expected = '<string \n   xmlns="urn:x">oh dear</string>\n         ';
    expect(markOf(expected, '<string xmlns="urn:x">oh dear</string>')).toBe('pass');
  });

  it('still fails a result with whitespace the expected XML does not have', () => {
    expect(markOf('<a>b</a>', '<a>b</a> ')).toBe('fail');
    expect(markOf('<a>b</a>', '<a> b</a>')).toBe('fail');
  });
});
