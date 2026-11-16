import { describe, expect, it } from 'vitest';
import { genericResumeBaseName } from '../src/resume/naming.js';

describe('genericResumeBaseName', () => {
  it('builds a PascalCase first and last name', () => {
    expect(genericResumeBaseName('Ryan Wendell')).toBe('RyanWendell-Resume');
  });

  it('normalizes lowercase names', () => {
    expect(genericResumeBaseName('ryan wendell')).toBe('RyanWendell-Resume');
  });

  it('drops generational suffixes', () => {
    expect(genericResumeBaseName('Ryan Wendell Jr.')).toBe(
      'RyanWendell-Resume',
    );
  });

  it('removes punctuation from name parts', () => {
    expect(genericResumeBaseName("Anne-Marie O'Connor")).toBe(
      'AnneMarieOConnor-Resume',
    );
  });

  it('falls back to the first name when no last name exists', () => {
    expect(genericResumeBaseName('Ryan')).toBe('Ryan-Resume');
  });

  it('falls back to a generic name when the fact bank has no name', () => {
    expect(genericResumeBaseName(undefined)).toBe('resume-generic');
  });
});
