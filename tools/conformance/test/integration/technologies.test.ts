import { describe, expect, it } from 'vitest';
import { processorsOf, processorsToRun, technologyOf } from '../../src/technologies.ts';

describe('the processors a run covers', () => {
  it.each([
    ['qt3', ['exemplar'], ['exemplar', 'exemplar-async']],
    ['xslt30', ['exemplar', 'saxon-he'], ['exemplar', 'exemplar-async', 'saxon-he']],
    ['qt3', ['exemplar-async', 'exemplar'], ['exemplar-async', 'exemplar']],
    ['qt3', ['exemplar-async'], ['exemplar-async']],
    ['xmlts', ['exemplar'], ['exemplar']],
    ['dom', ['saxon-he', 'exemplar'], ['exemplar']],
  ])('%s with %j named runs %j, exemplar bringing all of its processors', (id, requested, expected) => {
    expect(processorsToRun(technologyOf(id), requested, { all: false })).toEqual(expected);
  });

  it("runs exemplar's processors and the reference when none is named, and every processor with --all", () => {
    const qt3 = technologyOf('qt3');
    expect(processorsToRun(qt3, undefined, { all: false })).toEqual(['exemplar', 'exemplar-async', 'saxon-he']);
    expect(processorsToRun(qt3, undefined, { all: true })).toEqual(processorsOf(qt3));
  });
});
