import type { Resume } from './types.js';

export interface OpeningVerbIssue {
  verb: string;
  count: number;
}

export interface VerbFamilyIssue {
  family: string;
  count: number;
}

/**
 * Common resume verb families. Inflected forms count as the same word so a
 * resume cannot hide repetition behind "build", "built", and "building".
 */
const VERB_FORMS: Record<string, string[]> = {
  build: [
    'build',
    'builds',
    'building',
    'built',
    'builder',
    'rebuild',
    'rebuilds',
    'rebuilding',
    'rebuilt',
  ],
  lead: ['lead', 'leads', 'leading', 'led'],
  deliver: ['deliver', 'delivers', 'delivering', 'delivered', 'delivery'],
  architect: ['architect', 'architects', 'architecting', 'architected'],
  design: ['design', 'designs', 'designing', 'designed'],
  implement: [
    'implement',
    'implements',
    'implementing',
    'implemented',
    'implementation',
  ],
  automate: ['automate', 'automates', 'automating', 'automated', 'automation'],
  optimize: ['optimize', 'optimizes', 'optimizing', 'optimized', 'optimization'],
  consolidate: [
    'consolidate',
    'consolidates',
    'consolidating',
    'consolidated',
    'consolidation',
  ],
  resolve: ['resolve', 'resolves', 'resolving', 'resolved'],
  orchestrate: [
    'orchestrate',
    'orchestrates',
    'orchestrating',
    'orchestrated',
    'orchestration',
  ],
  publish: ['publish', 'publishes', 'publishing', 'published'],
  record: ['record', 'records', 'recording', 'recorded'],
  define: ['define', 'defines', 'defining', 'defined'],
  launch: ['launch', 'launches', 'launching', 'launched'],
  create: ['create', 'creates', 'creating', 'created'],
  develop: ['develop', 'develops', 'developing', 'developed', 'development'],
  reduce: ['reduce', 'reduces', 'reducing', 'reduced', 'reduction'],
  improve: ['improve', 'improves', 'improving', 'improved', 'improvement'],
  scale: ['scale', 'scales', 'scaling', 'scaled'],
  engineer: ['engineer', 'engineers', 'engineering', 'engineered'],
  ship: ['ship', 'ships', 'shipping', 'shipped'],
  migrate: ['migrate', 'migrates', 'migrating', 'migrated', 'migration'],
  integrate: [
    'integrate',
    'integrates',
    'integrating',
    'integrated',
    'integration',
  ],
  maintain: ['maintain', 'maintains', 'maintaining', 'maintained', 'maintenance'],
  manage: ['manage', 'manages', 'managing', 'managed', 'management'],
  support: ['support', 'supports', 'supporting', 'supported'],
  test: ['test', 'tests', 'testing', 'tested'],
  deploy: ['deploy', 'deploys', 'deploying', 'deployed', 'deployment'],
  write: ['write', 'writes', 'writing', 'wrote', 'written'],
  drive: ['drive', 'drives', 'driving', 'drove', 'driven'],
  grow: ['grow', 'grows', 'growing', 'grew', 'grown', 'growth'],
  modernize: ['modernize', 'modernizes', 'modernizing', 'modernized'],
  transform: ['transform', 'transforms', 'transforming', 'transformed'],
  streamline: ['streamline', 'streamlines', 'streamlining', 'streamlined'],
  own: ['own', 'owns', 'owning', 'owned', 'ownership'],
  partner: ['partner', 'partners', 'partnering', 'partnered', 'partnership'],
  collaborate: [
    'collaborate',
    'collaborates',
    'collaborating',
    'collaborated',
    'collaboration',
  ],
  mentor: ['mentor', 'mentors', 'mentoring', 'mentored'],
  analyze: ['analyze', 'analyzes', 'analyzing', 'analyzed', 'analysis'],
};

const FORM_TO_FAMILY = new Map<string, string>();
for (const [family, forms] of Object.entries(VERB_FORMS)) {
  for (const form of forms) FORM_TO_FAMILY.set(form, family);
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

/**
 * Detect repeated verb families across the summary, work entries, and project
 * entries. This catches "build", "built", and "building" as one repetition.
 */
export function findRepeatedVerbFamilies(resume: Resume): VerbFamilyIssue[] {
  const titleTokens = new Set(
    tokens(
      [
        resume.basics?.label ?? '',
        ...(resume.work ?? []).map((entry) => entry.position ?? ''),
      ].join(' '),
    ),
  );
  return countVerbFamilies(prose(resume), titleTokens);
}

export function findRepeatedVerbFamiliesInText(
  text: string,
): VerbFamilyIssue[] {
  return countVerbFamilies([text]);
}

function countVerbFamilies(
  texts: string[],
  titleTokens = new Set<string>(),
): VerbFamilyIssue[] {
  const counts = new Map<string, number>();

  for (const text of texts) {
    for (const token of verbTokens(text)) {
      if (titleTokens.has(token)) continue;
      const family = FORM_TO_FAMILY.get(token);
      if (!family) continue;
      counts.set(family, (counts.get(family) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([family, count]) => ({ family, count }))
    .sort((a, b) => b.count - a.count || a.family.localeCompare(b.family));
}

function highlights(resume: Resume): string[] {
  return [
    ...(resume.work ?? []).flatMap((entry) => entry.highlights ?? []),
    ...(resume.projects ?? []).flatMap((entry) => entry.highlights ?? []),
  ];
}

function prose(resume: Resume): string[] {
  return [
    resume.basics?.summary ?? '',
    ...(resume.work ?? []).flatMap((entry) => [
      entry.summary ?? '',
      ...(entry.highlights ?? []),
    ]),
    ...(resume.projects ?? []).flatMap((entry) => [
      entry.description ?? '',
      ...(entry.highlights ?? []),
    ]),
  ].filter(Boolean);
}

function tokens(text: string): string[] {
  return String(text).toLowerCase().match(/[a-z]+/g) ?? [];
}

/**
 * Extract verb forms that occupy a verb-like position: the first word of a
 * sentence, the second half of a hyphenated compound, or a gerund after a time
 * phrase. This avoids counting nouns such as "API design" or "test suite".
 */
function verbTokens(text: string): string[] {
  const value = String(text);
  const result: string[] = [];

  for (const sentence of value.split(/(?<=[.!?])\s+/)) {
    const match = sentence.trim().match(/^([A-Za-z][A-Za-z'-]*)/);
    if (match) result.push(match[1].toLowerCase());
  }

  for (const match of value.matchAll(/\b[a-z]+-([a-z]+)\b/gi)) {
    result.push(match[1].toLowerCase());
  }

  for (const match of value.matchAll(
    /\b(?:years?|months?)\s+([a-z]+ing)\b/gi,
  )) {
    result.push(match[1].toLowerCase());
  }

  return result;
}
