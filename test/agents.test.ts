import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const proseAgents = [
  'dossier-tailor.md',
  'dossier-proposer.md',
  'dossier-answerer.md',
  'dossier-bullet-writer.md',
  'dossier-auditor.md',
];

describe('agent writing rules', () => {
  it.each(proseAgents)('%s applies the cringelinter pass', (agent) => {
    const prompt = readFileSync(join(process.cwd(), 'agents', agent), 'utf8');
    expect(prompt).toContain('## Cringelinter pass');
    expect(prompt).toContain('Keep every fact, number, name, date, and evidence');
  });

  it.each(proseAgents)('%s applies the ponytail pass', (agent) => {
    const prompt = readFileSync(join(process.cwd(), 'agents', agent), 'utf8');
    expect(prompt).toContain('## Ponytail pass');
    expect(prompt).toContain('never overrides the truth rules');
  });

  it.each(['dossier-tailor.md', 'dossier-bullet-writer.md'])(
    '%s requires varied opening verbs',
    (agent) => {
      const prompt = readFileSync(join(process.cwd(), 'agents', agent), 'utf8');
      expect(prompt).toContain('different verb');
      expect(prompt).toContain('verb family');
    },
  );

  it('keeps resume skill groups aligned with the fact bank', () => {
    const prompt = readFileSync(
      join(process.cwd(), 'agents', 'dossier-tailor.md'),
      'utf8',
    ).replace(/\s+/g, ' ');
    expect(prompt).toContain('Do not invent combined names');
    expect(prompt).toContain('capability categories');
    expect(prompt).toContain('USB, HDMI, or SATA');
  });

  it('matches resume keywords to the job description spelling', () => {
    const prompt = readFileSync(
      join(process.cwd(), 'agents', 'dossier-tailor.md'),
      'utf8',
    ).replace(/\s+/g, ' ');
    expect(prompt).toContain('## Job description keyword spelling');
    expect(prompt).toContain('If the job says `Node`, write `Node`');
    expect(prompt).toContain('scan the resume against your term list');
  });

  it('requires the proposer to write a complete cover letter', () => {
    const prompt = readFileSync(
      join(process.cwd(), 'agents', 'dossier-proposer.md'),
      'utf8',
    ).replace(/\s+/g, ' ');
    expect(prompt).toContain('complete cover letter');
    expect(prompt).toContain('Hi there');
    expect(prompt).toContain('Keep screening answers out of the cover letter');
  });
});
