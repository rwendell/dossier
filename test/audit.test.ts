import { describe, expect, it } from 'vitest';
import { findingLocation } from '../src/resume/audit.js';

const resume = {
  work: [{ name: 'Northern Trust' }, { name: 'BluBracket' }],
  projects: [{ name: 'Meal Planner' }],
  skills: [{ name: 'Tools & Practices' }],
  education: [{ institution: 'Iowa State University' }],
};

describe('findingLocation', () => {
  it('names the section instead of the JSON path', () => {
    expect(findingLocation('basics.summary', resume)).toBe('Summary');
    expect(findingLocation('basics.label', resume)).toBe('Headline');
    expect(findingLocation('basics.profiles[0]', resume)).toBe('Header');
    expect(findingLocation('work[0].summary', resume)).toBe(
      'Northern Trust · summary',
    );
    expect(findingLocation('work[1].highlights[0]', resume)).toBe(
      'BluBracket · highlight 1',
    );
    expect(findingLocation('projects[0].highlights[1]', resume)).toBe(
      'Meal Planner · highlight 2',
    );
    expect(findingLocation('skills[0].keywords', resume)).toBe(
      'Tools & Practices · skills',
    );
    expect(findingLocation('resume_trace.requirements[3]', resume)).toBe(
      'Evidence map · requirement 4',
    );
    expect(findingLocation('resume_trace.bullets[2]', resume)).toBe(
      'Evidence map',
    );
  });

  it('falls back to the field or raw path', () => {
    expect(findingLocation('work[0].url', resume)).toBe(
      'Northern Trust · url',
    );
    expect(findingLocation('work[0]', resume)).toBe('Northern Trust');
    expect(findingLocation('education[0]', resume)).toBe(
      'Iowa State University',
    );
    expect(findingLocation('unknown[0]', resume)).toBe('unknown[0]');
    expect(findingLocation(undefined, resume)).toBe('');
  });
});
