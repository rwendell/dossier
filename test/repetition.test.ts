import { describe, expect, it } from 'vitest';
import {
  findRepeatedOpeningVerbs,
  findRepeatedVerbFamilies,
} from '../src/resume/repetition.js';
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

describe('findRepeatedVerbFamilies', () => {
  it('counts inflected forms across summary, work, and projects', () => {
    const resume: Resume = {
      basics: {
        label: 'Software Engineer',
        summary: 'Software engineer with 5 years building enterprise systems.',
      },
      work: [{ highlights: ['Built a multi-user application.'] }],
      projects: [
        {
          description: 'A Nix-built USB image.',
          highlights: ['Engineered the boot flow.'],
        },
      ],
    };

    expect(findRepeatedVerbFamilies(resume)).toEqual([
      { family: 'build', count: 3 },
    ]);
  });

  it('accepts different verb families', () => {
    const resume: Resume = {
      basics: {
        label: 'Software Engineer',
        summary: 'Software engineer with 5 years shipping systems.',
      },
      work: [{ highlights: ['Led a multi-user application.'] }],
      projects: [
        {
          description: 'A Nix-packaged USB image.',
          highlights: ['Engineered the boot flow.'],
        },
      ],
    };

    expect(findRepeatedVerbFamilies(resume)).toEqual([]);
  });
});
