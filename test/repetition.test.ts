import { describe, expect, it } from 'vitest';
import { findRepeatedOpeningVerbs } from '../src/resume/repetition.js';
import type { Resume } from '../src/resume/types.js';

describe('findRepeatedOpeningVerbs', () => {
  it('flags repeated first words across work and project highlights', () => {
    const resume: Resume = {
      work: [{ highlights: ['Built one', 'Built two', 'Led three'] }],
      projects: [{ highlights: ['Built four', 'Delivered five'] }],
    };

    expect(findRepeatedOpeningVerbs(resume)).toEqual([
      { verb: 'built', count: 3 },
    ]);
  });

  it('accepts unique opening verbs', () => {
    const resume: Resume = {
      work: [{ highlights: ['Built one', 'Led two'] }],
      projects: [{ highlights: ['Delivered three'] }],
    };

    expect(findRepeatedOpeningVerbs(resume)).toEqual([]);
  });

  it('ignores highlights that do not start with a word', () => {
    const resume: Resume = {
      work: [{ highlights: ['2024 results', 'Built one'] }],
    };

    expect(findRepeatedOpeningVerbs(resume)).toEqual([]);
  });
});
