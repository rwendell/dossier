import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import clipboard from 'clipboardy';
import { loadCareer } from '../career/load.js';
import { attachConfirmedFacts, applyConfirmedTargets } from '../evidence/confirmed.js';
import { runGapPreflight } from '../evidence/gap-picker.js';
import { loadConfig } from '../config/config.js';
import {
  displayPath,
  getRuntimeDir,
  resolveOutputDir,
} from '../config/paths.js';
import {
  verifyAnswer,
  type AnswerOutput,
} from '../evidence/verify.js';
import { readJobInput } from '../job/input.js';
import { loadLastJob } from '../job/last.js';
import type { Job } from '../job/types.js';
import { prepareAgents } from '../llm/agents.js';
import { LlmError, runAgentWithSpinner } from '../llm/providers.js';
import {
  hasProjectCache,
  loadCandidates,
} from '../projects/store.js';
import { findTailoredResume } from '../resume/find.js';
import { openFile } from '../util/open-file.js';
import { slugify } from '../util/slug.js';
import { writeRunLog } from '../util/run-log.js';
import {
  applyProfileToCareer,
  loadUpworkProfile,
  mapProfilePortfolio,
  type UpworkProfile,
} from '../upwork/profile.js';
import { buildAnswerPrompt } from './prompt.js';

export interface AnswerRunOptions {
  input?: string;
  out?: string;
  name?: string;
  title?: string;
  company?: string;
  url?: string;
  description?: string;
  client?: string;
  profile?: string;
  question: string;
  hint?: string[];
  provider?: string;
  model?: string;
  timeout?: number;
  refresh?: boolean;
  noCopy?: boolean;
  prompt?: boolean;
  preflight?: boolean;
  open?: boolean;
  debug?: boolean;
}

export async function runAnswer(options: AnswerRunOptions): Promise<void> {
  const { config } = loadConfig();

  const question = readTextInput(options.question);
  if (!question) {
    throw new Error('Provide a question with -q "<text>" or -q question.txt.');
  }

  // Answers are not freelance-specific: only fetch a profile when one is
  // passed explicitly.
  let profile: UpworkProfile | null = null;
  if (options.profile) {
    profile = await loadUpworkProfile(options.profile, {
      refresh: options.refresh,
      log: (message) => console.log(`dossier: ${message}`),
      warn: (message) => console.warn(`dossier: ${message}`),
    });
  }

  const { career } = loadCareer();
  attachConfirmedFacts(career);
  applyConfirmedTargets(career);
  if (profile) applyProfileToCareer(career, profile);
  if (profile) {
    const mapped = mapProfilePortfolio(profile, career, []);
    profile.portfolio = mapped.portfolio;
    profile.preferredSamples = mapped.preferredSamples;
  }

  const hint = readHints(options.hint);
  const client = readTextInput(options.client);

  const job = await resolveJob(options);
  if (!job.title) {
    throw new Error(
      'Could not determine a job title. Pass --title, or use a job URL/file with a title.',
    );
  }

  const slug =
    slugify([job.company, job.title].filter(Boolean).join(' ')) ||
    'application';

  const candidates = loadCandidates(career, job);
  if (candidates.length === 0 && !hasProjectCache()) {
    console.warn(
      'dossier: no project metadata cached; run `dossier sync github` or `dossier sync local` to include repositories.',
    );
  }
  if (profile) {
    const mapped = mapProfilePortfolio(profile, career, candidates);
    profile.portfolio = mapped.portfolio;
    profile.preferredSamples = mapped.preferredSamples;
  }

  const questionSlug = options.name
    ? slugify(options.name).slice(0, 70) || 'question'
    : answerSlug(question);

  const outDir = resolveOutputDir(config.output.dir, options.out);
  mkdirSync(outDir, { recursive: true });
  const base = resolve(outDir, `answer-${slug}.${questionSlug}`);
  const markdownPath = `${base}.md`;
  const jsonPath = `${base}.json`;

  const tailored = findTailoredResume(slug, outDir);
  if (tailored) {
    console.log(
      `dossier: using tailored resume ${displayPath(tailored.resumePath)}`,
    );
  }

  if (options.preflight !== false && options.prompt !== false) {
    await runGapPreflight({
      career,
      job,
      slug,
      candidates,
      base,
      provider: options.provider,
      model: options.model,
      timeout: options.timeout,
      debug: options.debug,
    });
  }

  const prompt = buildAnswerPrompt({
    career,
    job,
    slug,
    question,
    hint,
    client,
    profile,
    candidates,
    resume: tailored?.resume,
    trace: tailored?.trace,
  });

  console.log(
    `dossier: ${job.company ? `${job.company} — ` : ''}${job.title}`,
  );
  console.log(`dossier: ${truncate(question, 100)}`);
  if (profile) {
    console.log(`dossier: profile ${profile.name || profile.url}`);
  }
  console.log(`dossier: output ${displayPath(markdownPath)}`);

  if (options.debug) {
    writeRunLog(base, '.prompt.txt', prompt);
  }

  prepareAgents();
  let generated;
  try {
    generated = runAgentWithSpinner({
      prompt,
      agent: 'dossier-answerer',
      title: `Answer: ${slug}`,
      timeout: options.timeout ?? 10 * 60 * 1000,
      cwd: getRuntimeDir(),
      provider: options.provider,
      model: options.model,
      accept: (value) =>
        Boolean(
          value &&
            typeof value.answer === 'string' &&
            value.answer.trim(),
        ),
      onAttempt: ({ phase, label, reason, index, total }) => {
        if (phase !== 'failed') return;
        const next = index + 1 < total ? '; trying the next provider' : '';
        console.warn(`dossier: ${label} failed: ${reason}${next}`);
      },
    });
  } catch (error) {
    const raw = error instanceof LlmError ? error.raw : '';
    const logPath =
      raw || options.debug
        ? writeRunLog(base, '.opencode-output.jsonl', raw)
        : null;
    if (!(error instanceof LlmError)) throw error;
    const saved = logPath ? ` Raw output saved to ${logPath}.` : '';
    throw new Error(`${error.message}${saved}`);
  }

  const output = generated.output as unknown as AnswerOutput;
  if (typeof output.answer !== 'string' || !output.answer.trim()) {
    throw new Error('Model response is missing a non-empty "answer" string.');
  }

  const providerLabel = generated.model
    ? `${generated.provider.label} (${generated.model})`
    : `${generated.provider.label} (default model)`;
  console.log(`dossier: draft from ${providerLabel}`);

  const verification = verifyAnswer({
    output,
    career,
    candidates,
    hint,
    client,
    profile,
  });

  if (verification.errors.length > 0) {
    const logPath = writeRunLog(
      base,
      '.opencode-output.jsonl',
      generated.raw || '',
    );
    for (const error of verification.errors) {
      console.error(`  error: ${error}`);
    }
    for (const warning of verification.warnings) {
      console.error(`  warning: ${warning}`);
    }
    throw new Error(
      `Answer failed verification. Raw output saved to ${logPath}.`,
    );
  }

  for (const warning of verification.warnings) {
    console.warn(`dossier: warning: ${warning}`);
  }

  if (options.debug) {
    writeRunLog(base, '.prompt.txt', prompt);
    writeRunLog(base, '.opencode-output.jsonl', generated.raw || '');
  }

  const answer = output.answer.trim();
  writeFileSync(markdownPath, `${answer}\n`);
  writeFileSync(
    jsonPath,
    `${JSON.stringify(
      {
        job: {
          company: job.company,
          title: job.title,
          url: job.url,
          slug,
          details: job.details ?? {},
        },
        profile: profile
          ? {
              url: profile.url,
              name: profile.name,
              title: profile.title,
              location: profile.location,
              rate: profile.rate,
              portfolio: profile.portfolio,
              fetchedAt: profile.fetchedAt,
              cached: Boolean(profile.cached),
            }
          : null,
        question,
        hint: hint || null,
        questionType: output.question_type ?? 'other',
        answer,
        claims: output.claims ?? [],
        evidence: output.evidence ?? [],
        gaps: output.gaps ?? [],
        followUp: output.follow_up ?? [],
        provider: generated.provider.label,
        model: generated.model,
        cost: generated.stats?.cost ?? 0,
        generatedAt: new Date().toISOString(),
        sources: {
          profile: profile?.cachePath ?? null,
          resume: tailored?.resumePath ?? null,
          trace: tailored?.tracePath ?? null,
        },
      },
      null,
      '\t',
    )}\n`,
  );

  for (const warning of verification.warnings) {
    console.warn(`dossier: warning: ${warning}`);
  }
  console.log(
    `dossier: verified ${verification.claimCount} claim(s), ${verification.evidenceCount} evidence id(s), ${verification.gapCount} gap(s)`,
  );
  console.log(`dossier: saved ${markdownPath}`);

  if (!options.noCopy) {
    try {
      await clipboard.write(answer);
      console.log('dossier: copied to clipboard');
    } catch {
      console.warn(
        `dossier: could not copy to clipboard. Answer saved at ${markdownPath}.`,
      );
    }
  }

  console.log('');
  console.log(answer);

  if ((output.follow_up ?? []).length > 0) {
    console.log('');
    console.log('dossier: follow-up:');
    for (const item of output.follow_up ?? []) console.log(`  - ${item}`);
  }

  if ((output.gaps ?? []).length > 0) {
    console.log('');
    console.log('dossier: gaps:');
    for (const gap of output.gaps ?? []) console.log(`  - ${gap}`);
  }

  const shouldOpen = options.open ?? config.output.open;
  if (shouldOpen && !openFile(markdownPath)) {
    console.warn(
      `dossier: could not open ${markdownPath}. Open it manually.`,
    );
  }
}

function answerSlug(value: string): string {
  const slug = slugify(value);
  if (slug.length <= 50) return slug || 'question';
  const cut = slug.slice(0, 50);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash > 10 ? cut.slice(0, lastDash) : cut) || 'question';
}

function readHints(values: string[] | undefined): string {
  if (!Array.isArray(values)) return '';
  return values
    .map((value) => readTextInput(value))
    .filter(Boolean)
    .join('\n\n');
}

function readTextInput(value: string | undefined): string {
  if (!value) return '';
  const path = resolve(process.cwd(), value);
  if (existsSync(path) && statSync(path).isFile()) {
    return readFileSync(path, 'utf8').trim();
  }
  return String(value).trim();
}

function truncate(value: string, length: number): string {
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

async function resolveJob(options: AnswerRunOptions): Promise<Job> {
  const hasJobSource = Boolean(
    options.input ||
      options.description ||
      options.url ||
      options.title ||
      options.company,
  );
  if (!hasJobSource) {
    const last = loadLastJob();
    if (!last) {
      throw new Error(
        'No job given and no recent job cached. Run `dossier tailor <job>` first, or pass a job URL/file.',
      );
    }
    console.log(
      `dossier: using last job ${last.company ? `${last.company} — ` : ''}${last.title}`,
    );
    return last;
  }
  return readJobInput({
    input: options.input,
    title: options.title,
    company: options.company,
    url: options.url,
    description: options.description,
  });
}
