import { describe, expect, it } from 'vitest';
import { CareerSchema } from '../src/career/schema.js';
import { jobFromCareer } from '../src/job/career.js';

describe('jobFromCareer', () => {
  it('uses the generic title and the fact bank as the source', () => {
    const career = CareerSchema.parse({
      basics: { label: 'Senior Engineer' },
      generic: { title: 'Software Engineer' },
    });
    const job = jobFromCareer(career);
    expect(job.title).toBe('Software Engineer');
    expect(job.source).toBe('career');
    expect(job.body).toContain('career fact bank');
    expect(job.company).toBe('');
    expect(job.url).toBe('');
  });

  it('falls back to the profile label', () => {
    const career = CareerSchema.parse({ basics: { label: 'Staff Engineer' } });
    expect(jobFromCareer(career).title).toBe('Staff Engineer');
  });

  it('falls back to a generic software engineer title', () => {
    expect(jobFromCareer(CareerSchema.parse({})).title).toBe(
      'Software Engineer',
    );
  });
});
