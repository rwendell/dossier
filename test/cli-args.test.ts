import { describe, expect, it } from 'vitest';
import { normalizeCliArgs } from '../src/cli/args.js';

describe('normalizeCliArgs', () => {
  it('normalizes --questions - to an equals form', () => {
    expect(
      normalizeCliArgs(['proposal', 'job.md', '--questions', '-']),
    ).toEqual(['proposal', 'job.md', '--questions=-']);
  });

  it('leaves other arguments alone', () => {
    expect(
      normalizeCliArgs(['proposal', 'job.md', '--questions', 'file.md']),
    ).toEqual(['proposal', 'job.md', '--questions', 'file.md']);
  });
});
