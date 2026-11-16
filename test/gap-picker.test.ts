import { describe, expect, it } from 'vitest';
import { CareerSchema } from '../src/career/schema.js';
import {
  targetChoices,
  targetLabel,
} from '../src/evidence/gap-picker.js';

const career = CareerSchema.parse({
  roles: [{ id: 'northern-trust', company: 'Northern Trust' }],
  projects: [{ id: 'meal-planner', name: 'Meal Planner' }],
});

describe('gap targets', () => {
  it('lists the shared targets and career entries', () => {
    expect(targetChoices(career)).toEqual([
      { name: 'Skills only', value: 'skills' },
      {
        name: 'Acknowledge only — already covered, no new bullet',
        value: 'acknowledged',
      },
      { name: 'Summary / framing', value: 'summary' },
      { name: 'Role: Northern Trust', value: 'role:northern-trust' },
      { name: 'Project: Meal Planner', value: 'project:meal-planner' },
    ]);
  });

  it('labels saved targets', () => {
    expect(targetLabel('skills', career)).toBe('Skills');
    expect(targetLabel('summary', career)).toBe('Summary');
    expect(targetLabel('acknowledged', career)).toBe('Acknowledged only');
    expect(targetLabel('role:northern-trust', career)).toBe(
      'Role: Northern Trust',
    );
    expect(targetLabel('project:meal-planner', career)).toBe(
      'Project: Meal Planner',
    );
  });
});
