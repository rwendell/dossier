import type { Resume } from './types.js';

export interface OpeningVerbIssue {
  verb: string;
  count: number;
}

/**
 * Detect repeated first words across work and project highlights. Resume
 * bullets should start with varied action verbs, not the same verb each time.
 */
export function findRepeatedOpeningVerbs(resume: Resume): OpeningVerbIssue[] {
  const counts = new Map<string, number>();

  for (const text of highlights(resume)) {
    const match = String(text).trim().match(/^([A-Za-z][A-Za-z'-]*)/);
    if (!match) continue;
    const verb = match[1].toLowerCase();
    counts.set(verb, (counts.get(verb) ?? 0) + 1);
  }

  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([verb, count]) => ({ verb, count }))
    .sort((a, b) => b.count - a.count || a.verb.localeCompare(b.verb));
}

function highlights(resume: Resume): string[] {
  return [
    ...(resume.work ?? []).flatMap((entry) => entry.highlights ?? []),
    ...(resume.projects ?? []).flatMap((entry) => entry.highlights ?? []),
  ];
}
