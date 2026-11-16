import { stringify as stringifyYaml } from 'yaml';
import type { Career, ConfirmedFact } from '../career/schema.js';
import type { Candidate } from '../evidence/verify.js';

export function activeConfirmedFacts(career: Career): ConfirmedFact[] {
  return (career.confirmed ?? []).filter(
    (fact) => fact.text && !fact.merged && fact.target !== 'acknowledged',
  );
}

/**
 * Keep merged and acknowledged facts out of prompts. They remain available to
 * evidence verification, but they should not shape new prose.
 */
export function promptCareer(career: Career): Career {
  return {
    ...career,
    confirmed: activeConfirmedFacts(career),
  };
}

export function confirmedFactsSection(career: Career): string[] {
  const facts = activeConfirmedFacts(career);
  return facts.length > 0
    ? ['', '<confirmed_facts>', stringifyYaml(facts).trim(), '</confirmed_facts>']
    : [];
}

export function codeSignalsSections(candidates: Candidate[]): string[] {
  const entries = candidates
    .filter((candidate) => candidate.signals)
    .map((candidate) => ({
      evidence: candidate.evidence,
      name: candidate.displayName ?? candidate.name,
      languages: candidate.signals?.languages,
      manifests: candidate.signals?.manifests,
      dependencies: candidate.signals?.dependencies.slice(0, 20),
      scripts: candidate.signals?.scripts,
      bins: candidate.signals?.bins,
      published: candidate.signals?.published,
      signals: candidate.signals?.signals,
    }));
  return entries.length > 0
    ? ['', '<code_signals>', stringifyYaml(entries).trim(), '</code_signals>']
    : [];
}
