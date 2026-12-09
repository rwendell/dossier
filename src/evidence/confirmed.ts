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
    const declined =
      String(input.target || 'skills').trim() !== 'acknowledged' &&
      (isNoteClaim(text) || isSkipInstruction(input.description));
    // A decline is not a claim: record the gap as acknowledged so it stays
    // resolved without injecting the instruction as a resume bullet.
    const claim = declined ? String(input.requirement || text).trim() : text;
    const key = normalize(claim);
    if (existing.has(key)) continue;

    const fact: ConfirmedFact = {
      id: uniqueId(claim, facts),
      text: claim,
      requirement: String(input.requirement ?? text).trim(),
      skills: declined ? [] : cleanSkills(input.skills ?? keywords(claim)),
      target: declined
        ? 'acknowledged'
        : String(input.target || 'skills').trim(),
      source: 'user-confirmed',
      addedAt: now.toISOString(),
      ...(job ? { job } : {}),
    };
    if (declined) {
      fact.justification = String(
        input.description || input.justification || text,
      ).trim();
    } else {
      if (input.description?.trim()) {
        fact.description = input.description.trim();
      }
      if (input.justification?.trim()) {
        fact.justification = input.justification.trim();
      }
    }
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
  const merged = [...career.confirmed].map(noteAsAcknowledged);
  const seen = new Set(merged.map((fact) => normalize(fact.text)));
  for (const fact of facts) {
    const entry = noteAsAcknowledged(fact);
    const key = normalize(entry.text);
    if (seen.has(key)) continue;
    merged.push(entry);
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

/**
 * A free-text answer that declines the gap ("skip this", "already covered")
 * is not a claim about the candidate's work.
 */
export function isSkipInstruction(value: unknown): boolean {
  return SKIP_INSTRUCTION.test(String(value ?? '').trim());
}

/**
 * Resume claims are written as implied-first-person achievements ("Led...",
 * "Built..."). Internal notes talk to the tool or the author: expletive
 * openers, first/second person, instructions, or resume vocabulary.
 */
export function looksLikeNote(value: unknown): boolean {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return false;
  let score = 0;
  if (NOTE_EXPLETIVE.test(text)) score += 2;
  if (NOTE_LABEL.test(text)) score += 2;
  if (NOTE_INSTRUCTION.test(text)) score += 2;
  if (NOTE_META.test(text)) score += 1;
  if (NOTE_OPENERS.test(text)) score += 1;
  if (NOTE_PERSON.test(text)) score += 1;
  if (NOTE_ASIDE.test(text)) score += 1;
  return score >= 2;
}

/** True when a stored text is a note rather than a resume claim. */
export function isNoteClaim(value: unknown): boolean {
  return isSkipInstruction(value) || looksLikeNote(value);
}

const SKIP_INSTRUCTION =
  /(?:^skip[.!]?$|\b(?:(?:we|you|i) can (?:just )?skip|skip (?:adding|this|it|that|the)|(?:don'?t|do not|no need to) add|no (?:new )?bullet|already (?:listed|covered|in the (?:resume|summary))|leave (?:this|it) out|omit (?:this|it))\b)/i;

const NOTE_EXPLETIVE =
  /^(?:it|this|that|these|those) (?:was|is|are|were|has|have|had|will|would|should|could)\b/i;
const NOTE_LABEL = /^(?:note|todo|reminder)\b/i;
const NOTE_INSTRUCTION =
  /\b(?:can|could|should|would) (?:just )?(?:skip|add|use|drop|ignore|leave)\b|\b(?:make sure|take a look|have a look|just want|i want|don'?t forget|do not forget|let'?s)\b/i;
const NOTE_META =
  /\b(?:this|that|the|actual|new) (?:resume|bullet|summary)(?=$|[.,;:!?)])|\bskill bank\b/i;
const NOTE_OPENERS =
  /^(?:again|also|already|note|todo|reminder|skip|add|make|check|see|take|remember|don'?t|do not)\b/i;
const NOTE_PERSON = /\b(?:i|we|my|our|me|us|you|your)\b/i;
const NOTE_ASIDE =
  /\([^)]*\b(?:i|we|my|our|you|see|check|look|want|sure)\b[^)]*\)/i;

/**
 * Turn a stored note back into an acknowledgement so it resolves its gap
 * without being injected into a role or project as a bullet.
 */
function noteAsAcknowledged(fact: ConfirmedFact): ConfirmedFact {
  if (fact.target === 'acknowledged' || !isNoteClaim(fact.text)) {
    return fact;
  }
  return {
    ...fact,
    text: String(fact.requirement || fact.text).trim(),
    target: 'acknowledged',
    skills: [],
    justification: fact.justification ?? fact.description ?? fact.text,
  };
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
