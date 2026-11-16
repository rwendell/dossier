import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import {
  ConfirmedFactSchema,
  type Career,
  type ConfirmedFact,
} from '../career/schema.js';
import { getConfirmedFactsFile } from '../config/paths.js';
import { slugify } from '../util/slug.js';

const ConfirmedFactsFileSchema = z
  .object({
    version: z.number().default(1),
    updatedAt: z.string().optional(),
    confirmed: z.array(ConfirmedFactSchema).default([]),
  })
  .passthrough();

export interface AddConfirmedOptions {
  path?: string;
  job?: string;
  now?: Date;
}

export interface ConfirmedGapInput {
  text: string;
  requirement?: string;
  description?: string;
  justification?: string;
  target?: string;
  skills?: string[];
}

export interface AddConfirmedResult {
  added: ConfirmedFact[];
  facts: ConfirmedFact[];
  path: string;
}

export function loadConfirmedFacts(
  path = getConfirmedFactsFile(),
): ConfirmedFact[] {
  if (!existsSync(path)) return [];
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as unknown;
    return ConfirmedFactsFileSchema.parse(raw).confirmed;
  } catch {
    return [];
  }
}

export function saveConfirmedFacts(
  facts: ConfirmedFact[],
  path = getConfirmedFactsFile(),
): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(
    path,
    `${JSON.stringify(
      {
        version: 2,
        updatedAt: new Date().toISOString(),
        confirmed: facts,
      },
      null,
      2,
    )}\n`,
  );
  return path;
}

export function addConfirmedGaps(
  gaps: Array<string | ConfirmedGapInput>,
  {
    path = getConfirmedFactsFile(),
    job,
    now = new Date(),
  }: AddConfirmedOptions = {},
): AddConfirmedResult {
  const facts = loadConfirmedFacts(path);
  const existing = new Set(facts.map((fact) => normalize(fact.text)));
  const added: ConfirmedFact[] = [];

  for (const gap of gaps) {
    const input = typeof gap === 'string' ? { text: gap } : gap;
    const text = String(input.text ?? '').trim();
    if (!text) continue;
    const key = normalize(text);
    if (existing.has(key)) continue;

    const fact: ConfirmedFact = {
      id: uniqueId(text, facts),
      text,
      requirement: String(input.requirement ?? text).trim(),
      ...(input.description?.trim()
        ? { description: input.description.trim() }
        : {}),
      ...(input.justification?.trim()
        ? { justification: input.justification.trim() }
        : {}),
      skills: cleanSkills(input.skills ?? keywords(text)),
      target: String(input.target || 'skills').trim(),
      source: 'user-confirmed',
      addedAt: now.toISOString(),
      ...(job ? { job } : {}),
    };
    facts.push(fact);
    added.push(fact);
    existing.add(key);
  }

  if (added.length > 0) saveConfirmedFacts(facts, path);
  return { added, facts, path };
}

/**
 * Merge confirmed facts from the cache into the in-memory career fact bank.
 * The prompt and verifier then see them as `user:<id>` evidence.
 */
export function attachConfirmedFacts(
  career: Career,
  facts = loadConfirmedFacts(),
): ConfirmedFact[] {
  const merged = [...career.confirmed];
  const seen = new Set(merged.map((fact) => normalize(fact.text)));
  for (const fact of facts) {
    const key = normalize(fact.text);
    if (seen.has(key)) continue;
    merged.push(fact);
    seen.add(key);
  }
  career.confirmed = merged;
  return merged;
}

/**
 * Inject confirmed role/project targets into the career entries so the model
 * sees them in the right context instead of guessing where they belong.
 */
export function applyConfirmedTargets(career: Career): void {
  for (const fact of career.confirmed) {
    if (fact.merged) continue;
    if (fact.target.startsWith('role:')) {
      const roleId = fact.target.slice('role:'.length);
      const role = career.roles.find((entry) => entry.id === roleId);
      if (!role) continue;
      const id = `confirmed:${fact.id}`;
      if (role.achievements.some((entry) => entry.id === id)) continue;
      role.achievements.push({
        id,
        text: fact.text,
        skills: fact.skills,
        strength: 4,
        source: 'user-confirmed',
      });
      continue;
    }

    if (fact.target.startsWith('project:')) {
      const projectId = fact.target.slice('project:'.length);
      const project = career.projects.find(
        (entry) => entry.id === projectId,
      );
      if (!project) continue;
      const id = `confirmed:${fact.id}`;
      if (project.highlights.some((entry) => entry.id === id)) continue;
      project.highlights.push({
        id,
        text: fact.text,
        skills: fact.skills,
        source: 'user-confirmed',
      });
    }
  }
}

export function filterUnresolvedGaps(
  gaps: string[],
  facts: ConfirmedFact[],
  transferable: Array<{ terms: string[] }> = [],
): string[] {
  return gaps.filter(
    (gap) =>
      !confirmedGapResolved(gap, facts) &&
      !transferableGapResolved(gap, transferable),
  );
}

function transferableGapResolved(
  gap: string,
  transferable: Array<{ terms: string[] }>,
): boolean {
  const target = normalize(gap);
  if (target.length < 3) return false;

  return transferable.some((entry) =>
    entry.terms.some((term) => {
      const value = normalize(term);
      if (value.length < 3) return false;
      return target.includes(value) || value.includes(target);
    }),
  );
}

export function confirmedGapResolved(
  gap: string,
  facts: ConfirmedFact[],
): boolean {
  const target = normalize(gap);
  if (target.length < 3) return false;

  return facts.some((fact) => {
    const candidates = [fact.text, ...fact.skills];
    return candidates.some((candidate) => {
      const value = normalize(candidate);
      if (value.length < 3) return false;
      return target.includes(value) || value.includes(target);
    });
  });
}

function uniqueId(text: string, facts: ConfirmedFact[]): string {
  const base = slugify(text).slice(0, 48) || 'fact';
  const ids = new Set(facts.map((fact) => fact.id));
  if (!ids.has(base)) return base;
  let index = 2;
  while (ids.has(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

export function suggestSkillKeywords(text: string): string[] {
  return keywords(text);
}

function cleanSkills(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const text = String(value ?? '').trim();
    const key = normalize(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(text);
  }
  return result;
}

function keywords(text: string): string[] {
  const words = normalize(text)
    .split(' ')
    .filter((word) => word.length > 2 && !STOPWORDS.has(word));
  return [...new Set(words)].slice(0, 12);
}

function normalize(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9+#.]+/g, ' ')
    .trim();
}

const STOPWORDS = new Set(
  `and or the a an with for from such as of to in on at by is are was were be been being this that these those using use used experience experienced work working knowledge familiar familiarity plus years year between multiple systems proficiency complex flows particularly designing developing applications`.split(
    /\s+/,
  ),
);
