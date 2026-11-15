import { describe, expect, it } from 'vitest';
import { shouldRunGapPreflight } from '../src/resume/preflight.js';

const jobRun = {
  generic: false,
  preflight: true,
  prompt: true,
  interactive: true,
};

describe('shouldRunGapPreflight', () => {
  it('runs for an interactive job run', () => {
    expect(shouldRunGapPreflight(jobRun)).toBe(true);
  });

  it('skips generic resumes', () => {
    expect(shouldRunGapPreflight({ ...jobRun, generic: true })).toBe(false);
  });

  it('skips when preflight, prompting, or interaction is disabled', () => {
    expect(shouldRunGapPreflight({ ...jobRun, preflight: false })).toBe(false);
    expect(shouldRunGapPreflight({ ...jobRun, prompt: false })).toBe(false);
    expect(shouldRunGapPreflight({ ...jobRun, interactive: false })).toBe(false);
  });
});
