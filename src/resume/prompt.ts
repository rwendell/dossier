import { stringify as stringifyYaml } from 'yaml';
import type { Career } from '../career/schema.js';
import type { Candidate } from '../evidence/verify.js';
import type { Job } from '../job/types.js';
import {
  activeConfirmedFacts,
  codeSignalsSections,
  promptCareer,
} from '../prompt/shared.js';
import type { Resume, Trace } from './types.js';

export interface TailorPromptInput {
  career: Career;
  job: Job;
  slug: string;
  candidates: Candidate[];
}

export function buildTailorPrompt({
  career,
  job,
  slug,
  candidates,
}: TailorPromptInput): string {
  const sections: string[] = [
    '<application>',
    `company: ${job.company || '(not provided)'}`,
    `title: ${job.title}`,
    `url: ${job.url || '(not provided)'}`,
    `slug: ${slug}`,
    '</application>',
    '',
    '<job_description>',
    job.body || job.title,
    '</job_description>',
  ];

  if (job.details && Object.keys(job.details).length > 0) {
    sections.push(
      '',
      '<job_details>',
      stringifyYaml(job.details).trim(),
      '</job_details>',
    );
  }

  sections.push(
    '',
    '<career>',
    stringifyYaml(promptCareer(career)).trim(),
    '</career>',
  );

  const confirmedFacts = activeConfirmedFacts(career);
  if (confirmedFacts.length > 0) {
    sections.push(
      '',
      '<confirmed_facts>',
      stringifyYaml(confirmedFacts).trim(),
      '</confirmed_facts>',
    );
  }

  sections.push(
    '',
    '<project_candidates>',
    JSON.stringify(candidates, null, 2),
    '</project_candidates>',
  );
  sections.push(...codeSignalsSections(candidates));

  const preferredProjects = (career.preferredProjects ?? []).filter(Boolean);
  if (preferredProjects.length > 0) {
    sections.push(
      '',
      '<project_preferences>',
      stringifyYaml(preferredProjects).trim(),
      '</project_preferences>',
    );
  }

  sections.push(
    '',
    "The project entries above are candidates, not verified facts. They may come from personal GitHub, organizations, or local project repositories. Use a candidate only when it directly demonstrates a requirement and its README or local commit context supports the claim. Cite the entry's `evidence` value. Do not include a candidate merely because it is recent or pinned.",
    '`<code_signals>` are deterministic facts from project manifests and source files. Use them for hard-fact skills such as languages, APIs, agent/LLM work, browser automation, testing, and CLI tooling, and cite the project evidence id.',
    preferredProjects.length > 0
      ? '`<project_preferences>` is the candidate\'s explicit ranking of projects. When several projects support the job, prefer the higher-ranked one, but never include an irrelevant project just because it is ranked.'
      : '',
    confirmedFacts.length > 0
      ? '`<confirmed_facts>` are self-confirmed by the candidate. Cite them as `user:<id>` evidence. Use them for skills, tools, and summary framing; never use them to invent employers, titles, dates, metrics, or scope. Each fact has `requirement` (the original job requirement) and `text` (the candidate\'s claim). Use `text` as the source claim and rewrite it as a concrete resume bullet; do not copy the requirement or claim verbatim. For `target: skills`, add the fact\'s `skills` keywords to `skills[].keywords`. For `target: role:<id>` or `target: project:<id>`, use the injected `confirmed:<id>` achievement or highlight in that entry. If the target already has a highlight covering the same feature, merge the new detail into it instead of adding a second overlapping bullet. Preserve the existing unique details and append the new detail as a second sentence; remove only repeated project or technology names. For `target: summary`, use it in the summary. When a confirmed fact covers a requirement, mark it `covered` and cite the `user:` id instead of listing it as a gap.'
      : '',
    '',
    `Tailor the resume for the ${job.title} role${job.company ? ` at ${job.company}` : ''}.`,
    job.source === 'generic'
      ? 'This is a general-purpose resume, not a specific job. Follow the generic prioritization criteria in the job description. Do not analyze job requirements or report gaps; set `trace.requirements` and `trace.gaps` to empty arrays.'
      : '',
    'The resume must fit on exactly one page and fill it. Return the JSON object described in your system prompt. Output JSON only.',
  );

  return sections.join('\n');
}

export interface GapPromptInput {
  career: Career;
  job: Job;
  slug: string;
  candidates: Candidate[];
}

export function buildGapPrompt({
  career,
  job,
  slug,
  candidates,
}: GapPromptInput): string {
  const sections: string[] = [
    '<application>',
    `company: ${job.company || '(not provided)'}`,
    `title: ${job.title}`,
    `url: ${job.url || '(not provided)'}`,
    `slug: ${slug}`,
    '</application>',
    '',
    '<job_description>',
    job.body || job.title,
    '</job_description>',
  ];

  if (job.details && Object.keys(job.details).length > 0) {
    sections.push(
      '',
      '<job_details>',
      stringifyYaml(job.details).trim(),
      '</job_details>',
    );
  }

  sections.push(
    '',
    '<career>',
    stringifyYaml(promptCareer(career)).trim(),
    '</career>',
  );

  const confirmedFacts = activeConfirmedFacts(career);
  if (confirmedFacts.length > 0) {
    sections.push(
      '',
      '<confirmed_facts>',
      stringifyYaml(confirmedFacts).trim(),
      '</confirmed_facts>',
    );
  }

  const skills = career.skillGroups.flatMap((group) => group.keywords);
  if (skills.length > 0) {
    sections.push(
      '',
      '<documented_skills>',
      stringifyYaml(skills).trim(),
      '</documented_skills>',
    );
  }

  if (career.transferable.length > 0) {
    sections.push(
      '',
      '<transferable_terms>',
      stringifyYaml(career.transferable).trim(),
      '</transferable_terms>',
    );
  }

  const evidenceSummary = [
    ...career.roles.flatMap((role) =>
      role.achievements.map((achievement) => ({
        id: achievement.id,
        text: achievement.text,
        skills: achievement.skills ?? [],
      })),
    ),
    ...career.projects.flatMap((project) =>
      project.highlights.map((highlight) => ({
        id: highlight.id,
        text: highlight.text,
        skills: highlight.skills ?? [],
      })),
    ),
  ];
  if (evidenceSummary.length > 0) {
    sections.push(
      '',
      '<evidence_summary>',
      stringifyYaml(evidenceSummary).trim(),
      '</evidence_summary>',
    );
  }

  const projectSummary = candidates.map((candidate) => ({
    evidence: candidate.evidence,
    name: candidate.displayName ?? candidate.name,
    description: candidate.description,
    languages: candidate.languages ?? [],
    source: candidate.source,
  }));
  if (projectSummary.length > 0) {
    sections.push(
      '',
      '<project_summary>',
      stringifyYaml(projectSummary).trim(),
      '</project_summary>',
    );
  }

  const candidateLanguages = candidates
    .filter((candidate) => candidate.languages?.length)
    .map(
      (candidate) =>
        `${candidate.evidence ?? candidate.name}: ${candidate.languages!.join(', ')}`,
    );
  if (candidateLanguages.length > 0) {
    sections.push(
      '',
      '<candidate_languages>',
      candidateLanguages.join('\n'),
      '</candidate_languages>',
    );
  }

  sections.push(
    '',
    '<project_candidates>',
    JSON.stringify(candidates, null, 2),
    '</project_candidates>',
  );
  sections.push(...codeSignalsSections(candidates));

  sections.push(
    '',
    'Project entries are candidates, not verified facts. Use one only when it directly demonstrates a requirement and its README or local commit context supports the claim.',
    '`<code_signals>` are deterministic facts from project manifests and source files. Use them as direct evidence for languages, APIs, agent/LLM work, browser automation, testing, CLI tooling, and data systems. Cite the project evidence id.',
    '`<evidence_summary>` is a quick map of achievement and project-highlight ids. `<project_summary>` and `<candidate_languages>` are candidate metadata. The fact bank\'s `<documented_skills>` and a project\'s `languages` are evidence of skill proficiency; use both to avoid false gaps.',
    career.transferable.length > 0
      ? '`<transferable_terms>` maps evidence ids to candidate-confirmed adjacent terms. If a requirement is covered by a transferable term, mark it `partial` or `covered` with that evidence id; do not mark it `gap`.'
      : '',
    confirmedFacts.length > 0
      ? '`<confirmed_facts>` are self-confirmed by the candidate. Cite them as `user:<id>` and do not list a requirement they cover as a gap.'
      : '',
    '',
    'Identify 5-12 of the most important requirements in the job description. Mark each requirement `covered`, `partial`, or `gap`, and cite evidence ids from the sources above. Put every requirement that is not fully covered in `gaps`. Do not generate resume content. Return the JSON object described in your system prompt. Output JSON only.',
  );

  return sections.join('\n');
}

export interface BulletItem {
  requirement: string;
  target: string;
  description: string;
  context: unknown;
  index?: number;
}

export interface BulletPromptInput {
  career: Career;
  job: Job;
  items: BulletItem[];
}

export function buildBulletPrompt({
  career,
  job,
  items,
}: BulletPromptInput): string {
  return [
    '<application>',
    `company: ${job.company || '(not provided)'}`,
    `title: ${job.title}`,
    '</application>',
    '',
    '<items>',
    stringifyYaml(
      items.map((item, position) => ({
        index: item.index ?? position,
        requirement: item.requirement,
        target: item.target,
        description: item.description,
        context: item.context,
      })),
    ).trim(),
    '</items>',
    '',
    'The candidate wrote each `description` themselves. Use it as the source of truth. The `context` is for tone and technology vocabulary only; do not add facts it does not support. The `requirement` is what the bullet must demonstrate, not wording to copy.',
    'If the target context has existing highlights covering the same feature, a proposed option may merge them: preserve the existing unique details and add the new detail, removing only repeated project or technology names.',
    `The candidate's baseline summary is: ${career.summary || '(none)'}`,
    'For each item, write 2-3 concrete resume bullet options. Return the JSON object described in your system prompt. Output JSON only.',
  ].join('\n');
}

export interface AuditPromptInput {
  career: Career;
  job: Job;
  slug: string;
  resume: Resume;
  trace: Trace;
  steer?: string;
}

export function buildAuditPrompt({
  career,
  job,
  slug,
  resume,
  trace,
  steer,
}: AuditPromptInput): string {
  const sections: string[] = [
    '<application>',
    `company: ${job.company || '(not provided)'}`,
    `title: ${job.title}`,
    `url: ${job.url || '(not provided)'}`,
    `slug: ${slug}`,
    '</application>',
    '',
    '<job_description>',
    job.body || job.title,
    '</job_description>',
  ];

  if (job.details && Object.keys(job.details).length > 0) {
    sections.push(
      '',
      '<job_details>',
      stringifyYaml(job.details).trim(),
      '</job_details>',
    );
  }

  sections.push(
    '',
    '<career>',
    stringifyYaml(promptCareer(career)).trim(),
    '</career>',
  );

  const confirmedFacts = activeConfirmedFacts(career);
  if (confirmedFacts.length > 0) {
    sections.push(
      '',
      '<confirmed_facts>',
      stringifyYaml(confirmedFacts).trim(),
      '</confirmed_facts>',
    );
  }

  sections.push(
    '',
    '<tailored_resume>',
    JSON.stringify(resume, null, 2),
    '</tailored_resume>',
    '',
    '<resume_trace>',
    JSON.stringify(trace, null, 2),
    '</resume_trace>',
  );

  const writtenSteer = String(steer ?? '').trim();
  if (writtenSteer) {
    sections.push('', '<steer>', writtenSteer, '</steer>');
  }

  sections.push(
    '',
    'Audit the tailored resume against the job description and the career fact bank. Report concrete issues in `findings` and return the full corrected `resume` and `trace` in the same shape. Report at most six findings, highest impact first, and combine related issues.',
    'Never invent facts, employers, titles, dates, metrics, technologies, or scope. Preserve trace evidence and keep trace coverage complete; every work or project highlight needs a trace bullet.',
    'Delete or merge weak content instead of adding. Do not grow the draft; the command trims to one page.',
    writtenSteer
      ? '`<steer>` is the candidate\'s instruction for this pass. Apply it where it does not conflict with the truth rules.'
      : '',
    'If nothing needs changing, return an empty findings array and the resume and trace unchanged. Return JSON only.',
  );

  return sections.join('\n');
}
