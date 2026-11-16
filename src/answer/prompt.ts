import { stringify as stringifyYaml } from 'yaml';
import type { Career } from '../career/schema.js';
import type { Candidate } from '../evidence/verify.js';
import type { Job } from '../job/types.js';
import type { UpworkProfile } from '../upwork/profile.js';
import {
  activeConfirmedFacts,
  codeSignalsSections,
  promptCareer,
} from '../prompt/shared.js';

export interface AnswerPromptInput {
  career: Career;
  job: Job;
  slug: string;
  question: string;
  hint: string;
  client: string;
  profile: UpworkProfile | null;
  candidates: Candidate[];
  resume?: unknown;
  trace?: unknown;
}

export function buildAnswerPrompt({
  career,
  job,
  slug,
  question,
  hint,
  client,
  profile,
  candidates,
  resume,
  trace,
}: AnswerPromptInput): string {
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

  if (profile) {
    sections.push(
      '',
      '<upwork_profile>',
      stringifyYaml({
        url: profile.url,
        name: profile.name,
        title: profile.title,
        location: profile.location,
        skills: profile.skills,
        portfolio: profile.portfolio,
      }).trim(),
      '</upwork_profile>',
    );
  }

  if (client) {
    sections.push('', '<client_context>', client, '</client_context>');
  }
  if (hint) {
    sections.push('', '<hint>', hint, '</hint>');
  }

  const confirmedFacts = activeConfirmedFacts(career);
  const preferredProjects = (career.preferredProjects ?? []).filter(Boolean);

  sections.push(
    '',
    '<career>',
    stringifyYaml(promptCareer(career)).trim(),
    '</career>',
  );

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

  if (preferredProjects.length > 0) {
    sections.push(
      '',
      '<project_preferences>',
      stringifyYaml(preferredProjects).trim(),
      '</project_preferences>',
    );
  }

  if (resume) {
    sections.push(
      '',
      '<tailored_resume>',
      JSON.stringify(resume, null, 2),
      '</tailored_resume>',
    );
  }
  if (trace) {
    sections.push(
      '',
      '<resume_trace>',
      JSON.stringify(trace, null, 2),
      '</resume_trace>',
    );
  }

  sections.push(
    '',
    '<question>',
    question,
    '</question>',
    '',
    'Answer the question using only the sources above. When a tailored resume is present, use it as the primary framing.',
    '<upwork_profile> is the public Upwork profile. Use it for identity, location, skills, and portfolio context; the career fact bank takes precedence for employment, dates, metrics, and achievements.',
    'Project entries may come from personal GitHub, organizations, or local ~/projects repositories. Cite the entry\'s `evidence` value.',
    '`<code_signals>` are deterministic facts from project manifests and source files. Use them for hard-fact skills such as languages, APIs, agent/LLM work, browser automation, testing, and CLI tooling, and cite the project evidence id.',
    confirmedFacts.length > 0
      ? '`<confirmed_facts>` are self-confirmed by the candidate. Cite them as `user:<id>` in `claims`. Use them for skills, tools, and framing; never use them to invent employers, titles, dates, metrics, or scope. If one covers a requirement, mention it and cite it; do not list it as a gap.'
      : '',
    preferredProjects.length > 0
      ? '`<project_preferences>` is the candidate\'s explicit project ranking. Prefer higher-ranked projects when they support the answer, but never force an irrelevant one.'
      : '',
    career.transferable.length > 0
      ? '`<career>.transferable` maps evidence ids to candidate-confirmed adjacent terms. Use those terms only when the cited evidence supports them, and cite the evidence id.'
      : '',
    'Only state a rate, timeline, or availability that appears in `<client_context>` or `<hint>`; do not invent one.',
    'Never assert a current location, work authorization, citizenship, or residency unless it is explicit in the sources. If the question requires one and the sources are silent, put it in `gaps`.',
    'Keep plans, approach statements, opinions, and limitations out of `claims`. Put limitations in `gaps`; only candidate facts belong in `claims`.',
    'Return the JSON object described in your system prompt. Output JSON only.',
  );

  return sections.join('\n');
}
