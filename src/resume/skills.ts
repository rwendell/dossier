import type { Career, ConfirmedFact } from '../career/schema.js';
import type { Resume, ResumeSkillGroup } from './types.js';

export function filterExcludedSkills(
  resume: Resume,
  career: Career,
): string[] {
  const excluded = excludedSkillSet(career);
  if (excluded.size === 0) return [];

  const groups = Array.isArray(resume.skills) ? resume.skills : [];
  const removed: string[] = [];

  for (const group of groups) {
    if (!Array.isArray(group.keywords)) continue;
    group.keywords = group.keywords.filter((keyword) => {
      if (!excluded.has(normalizeSkill(keyword))) return true;
      removed.push(String(keyword));
      return false;
    });
  }

  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const keywords = groups[index]!.keywords;
    if (!Array.isArray(keywords) || keywords.length === 0) {
      groups.splice(index, 1);
    }
  }

  return [...new Set(removed)];
}

/**
 * Ensure confirmed facts with target `skills` appear in the resume skill
 * groups. The model is instructed to add them; this is the deterministic
 * fallback for when it forgets.
 */
export function ensureConfirmedSkills(
  resume: Resume,
  career: Career,
): string[] {
  const facts = career.confirmed.filter((fact) => fact.target === 'skills');
  if (facts.length === 0) return [];

  if (!Array.isArray(resume.skills) || resume.skills.length === 0) {
    resume.skills = [{ name: 'Additional', keywords: [] }];
  }

  const groups = resume.skills!;
  const excluded = excludedSkillSet(career);
  const added: string[] = [];

  for (const fact of facts) {
    for (const skill of fact.skills) {
      const normalized = normalizeSkill(skill);
      if (!normalized || excluded.has(normalized)) {
        continue;
      }
      if (hasKeyword(groups, normalized)) continue;

      const group = chooseSkillGroup(groups, fact);
      group.keywords ??= [];
      const display = displaySkill(skill);
      group.keywords.push(display);
      added.push(display);
    }
  }

  return [...new Set(added)];
}

export function findExcludedSkills(
  resume: Resume,
  career: Career,
): string[] {
  const excluded = excludedSkillSet(career);
  if (excluded.size === 0) return [];

  const found: string[] = [];
  for (const group of resume.skills ?? []) {
    for (const keyword of group.keywords ?? []) {
      if (excluded.has(normalizeSkill(keyword))) found.push(String(keyword));
    }
  }
  return [...new Set(found)];
}

export function excludedSkillSet(career: Career): Set<string> {
  return new Set([
    ...GENERIC_SKILL_TERMS,
    ...career.skillExclude.map((skill) => normalizeSkill(skill)),
  ]);
}

export function normalizeSkill(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function hasKeyword(groups: ResumeSkillGroup[], normalized: string): boolean {
  return groups.some((group) =>
    (group.keywords ?? []).some(
      (keyword) => normalizeSkill(keyword) === normalized,
    ),
  );
}

function chooseSkillGroup(
  groups: ResumeSkillGroup[],
  fact: ConfirmedFact,
): ResumeSkillGroup {
  const text = `${fact.text} ${fact.skills.join(' ')}`.toLowerCase();
  const category = classify(text);
  if (category) {
    const match = groups.find((group) =>
      (group.name ?? '').toLowerCase().includes(category),
    );
    if (match) return match;
  }
  return groups[groups.length - 1]!;
}

function classify(text: string): 'data' | 'language' | 'tool' | null {
  if (DATA_WORDS.some((word) => text.includes(word))) return 'data';
  if (LANGUAGE_WORDS.some((word) => text.includes(word))) return 'language';
  if (TOOL_WORDS.some((word) => text.includes(word))) return 'tool';
  return null;
}

function displaySkill(value: string): string {
  return String(value)
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase();
      const display = DISPLAY_NAMES.get(lower);
      if (display) return display;
      if (ACRONYMS.has(lower)) return lower.toUpperCase();
      return `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
    })
    .join(' ');
}

const LANGUAGE_WORDS = [
  'python',
  'java',
  'typescript',
  'javascript',
  'kotlin',
  'c#',
  'react',
  'svelte',
  'spring',
  'jpa',
  'hibernate',
  'sql',
];

const DATA_WORDS = [
  'aws',
  'gcp',
  'google cloud',
  'azure',
  'bigquery',
  'snowflake',
  'kafka',
  'data',
  'pipeline',
  'warehouse',
];

const TOOL_WORDS = [
  'gemini',
  'windsurf',
  'copilot',
  'chatgpt',
  'claude',
  'llm',
  'ai assistant',
  'automation',
  'git',
  'jest',
  'cypress',
  'terraform',
];

const GENERIC_SKILL_TERMS = new Set([
  'between',
  'multiple',
  'systems',
  'proficiency',
  'complex',
  'flows',
  'particularly',
  'designing',
  'developing',
  'applications',
  'observability',
  'automation',
  'monitoring',
  'testing',
  'deployment',
  'documentation',
  'troubleshooting',
  'collaboration',
  'communication',
  'delivery',
  'support',
  'requirements gathering',
  'stakeholder collaboration',
  'cross functional collaboration',
  'client delivery',
  'data pipelines',
  'data transformation',
  'developer tools',
  'usb',
  'hdmi',
  'sata',
  'problem solving',
  'leadership',
  'ownership',
  'adaptability',
  'quality',
  'scalability',
  'reliability',
  'performance',
  'security',
  'frontend',
  'front end',
  'backend',
  'back end',
  'full stack',
  'fullstack',
]);

const DISPLAY_NAMES = new Map([
  ['graphql', 'GraphQL'],
  ['github', 'GitHub'],
  ['javascript', 'JavaScript'],
  ['typescript', 'TypeScript'],
  ['postgresql', 'PostgreSQL'],
  ['mysql', 'MySQL'],
  ['sqlite', 'SQLite'],
  ['ios', 'iOS'],
]);

const ACRONYMS = new Set([
  'aws',
  'gcp',
  'api',
  'sql',
  'llm',
  'ci/cd',
  'html',
  'css',
  'json',
  'yaml',
  'oauth',
  'jwt',
  'rest',
  'usb',
  'ocr',
  'hr',
  'ui',
  'ux',
]);
