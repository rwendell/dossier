import { describe, expect, it } from 'vitest';
import { CareerSchema } from '../src/career/schema.js';
import {
  excludedSkillSet,
  filterExcludedSkills,
} from '../src/resume/skills.js';
import type { Resume } from '../src/resume/types.js';

const career = CareerSchema.parse({
  skillGroups: [{ name: 'Languages', keywords: ['TypeScript'] }],
  skillExclude: ['legacy-only'],
});

describe('skill specificity filter', () => {
  it('removes generic capability terms from resume skills', () => {
    const resume: Resume = {
      skills: [
        {
          name: 'Tools & Practices',
          keywords: [
            'Git',
            'Observability',
            'USB',
            'Developer Tools',
            'Data Pipelines',
            'CI/CD',
            'API Design',
          ],
        },
      ],
    };

    const removed = filterExcludedSkills(resume, career);

    expect(resume.skills).toEqual([
      {
        name: 'Tools & Practices',
        keywords: ['Git', 'CI/CD', 'API Design'],
      },
    ]);
    expect(removed).toEqual(
      expect.arrayContaining([
        'Observability',
        'USB',
        'Developer Tools',
        'Data Pipelines',
      ]),
    );
  });

  it('combines built-in fluff with career exclusions', () => {
    const excluded = excludedSkillSet(career);

    expect(excluded.has('observability')).toBe(true);
    expect(excluded.has('legacy only')).toBe(true);
  });
});
