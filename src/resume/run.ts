import {
  mkdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { checkbox, input, select } from '@inquirer/prompts';
import { loadCareer } from '../career/load.js';
import type { Career } from '../career/schema.js';
import { loadConfig } from '../config/config.js';
import {
  displayPath,
  getCacheDir,
  getRuntimeDir,
  getPrecursorDir,
  getTraceDir,
  precursorPathFor,
  resolveOutputDir,
  tracePathFor,
} from '../config/paths.js';
import {
  addConfirmedGaps,
  applyConfirmedTargets,
  attachConfirmedFacts,
  filterUnresolvedGaps,
  isSkipInstruction,
  suggestSkillKeywords,
} from '../evidence/confirmed.js';
import type { Candidate } from '../evidence/verify.js';
import { readJobInput } from '../job/input.js';
import type { Job } from '../job/types.js';
import { prepareAgents } from '../llm/agents.js';
import { LlmError, runAgentWithSpinner } from '../llm/providers.js';
import {
  hasProjectCache,
  loadCandidates,
} from '../projects/store.js';
import { slugify } from '../util/slug.js';
import { openFile } from '../util/open-file.js';
import { writeRunLog } from '../util/run-log.js';
import { withSpinnerAsync } from '../util/spinner.js';
import { styles, pc, wrapText } from '../util/style.js';
import {
  applyProfileToCareer,
  loadUpworkProfile,
} from '../upwork/profile.js';
import type { AuditDraft, AuditFinding } from './audit.js';
import { findingLocation } from './audit.js';
import { applyBasicsUrlPolicy } from './basics.js';
import {
  normalizeNumberSpacing,
  normalizeThemePunctuation,
} from './format.js';
import {
  MIN_FILL_HEIGHT,
  PAGE_CONTENT_HEIGHT,
  appendAchievement,
  collectUnusedAchievements,
  removeLastHighlight,
  trimResume,
  TRIM_PLANS,
} from './one-page.js';
import {
  buildAuditPrompt,
  buildBulletPrompt,
  buildGapPrompt,
  buildTailorPrompt,
} from './prompt.js';
import { shouldRunGapPreflight } from './preflight.js';
import { genericResumeBaseName } from './naming.js';
import { resolveFontOverride } from './fonts.js';
import {
  createPageMeasurer,
  getPdfPageCount,
  renderHtml,
  type PageMeasurer,
} from './render.js';
import { filterExcludedSkills, ensureConfirmedSkills } from './skills.js';
import { fillProjectBulletTrace, hasTraceCoverage, normalizeTraceEvidence } from './trace.js';
import type { Resume, TailoredDraft, Trace } from './types.js';
import { verifyTailoredResume } from './verify.js';

export interface TailorRunOptions {
  input?: string;
  out?: string;
  name?: string;
  title?: string;
  company?: string;
  url?: string;
  description?: string;
  generic?: boolean;
  profile?: string;
  noProfile?: boolean;
  theme?: string;
  provider?: string;
  model?: string;
  timeout?: number;
  refresh?: boolean;
  noRender?: boolean;
  open?: boolean;
  prompt?: boolean;
  preflight?: boolean;
  audit?: boolean;
  debug?: boolean;
}

export async function runTailor(options: TailorRunOptions): Promise<void> {
  const { config } = loadConfig();

  // Resume tailoring is freelance-agnostic: it only fetches a public profile
  // when one is passed explicitly. Otherwise basics come from career.yml and
  // career.private.yml.
  const profileUrl = options.noProfile ? '' : (options.profile ?? '');

  const { career } = loadCareer();
  attachConfirmedFacts(career);
  applyConfirmedTargets(career);

  if (profileUrl) {
    try {
      const profile = await loadUpworkProfile(profileUrl, {
        refresh: options.refresh,
        log: (message) => console.log(`dossier: ${message}`),
        warn: (message) => console.warn(`dossier: ${message}`),
      });
      applyProfileToCareer(career, profile);
    } catch (error) {
      if (options.profile) throw error;
      console.warn(
        `dossier: could not load configured Upwork profile: ${(error as Error).message}`,
      );
    }
  }

  const autoGeneric =
    !options.generic &&
    !options.input &&
    !options.description &&
    !options.url;
  const generic = Boolean(options.generic || autoGeneric);

  let job: Job;
  if (generic) {
    if (options.input) {
      throw new Error(
        '--generic builds a general resume and does not take a job file or URL.',
      );
    }
    if (autoGeneric) {
      console.log(
        'dossier: no job source provided; building the generic resume',
      );
    }
    const genericConfig = career.generic ?? {};
    job = {
      title:
        options.title ||
        String(genericConfig.title ?? 'Software Engineer'),
      company: options.company || '',
      url: options.url || '',
      body:
        options.description ||
        String(
          genericConfig.description ??
            'Build a general-purpose software engineering resume using the strongest and most broadly relevant evidence in the fact bank.',
        ),
      source: 'generic',
      details: {},
    };
  } else {
    job = await readJobInput({
      input: options.input,
      title: options.title,
      company: options.company,
      url: options.url,
      description: options.description,
    });
  }

  if (!job.title) {
    throw new Error(
      'Could not determine a job title. Pass --title, or use a job URL/file with a title.',
    );
  }

  const theme = options.theme || config.theme;
  const slug = generic
    ? 'generic'
    : slugify([job.company, job.title].filter(Boolean).join(' ')) ||
      'application';
  const outDir = resolveOutputDir(config.output.dir, options.out);
  mkdirSync(outDir, { recursive: true });
  const nameSlug = options.name
    ? slugify(options.name).slice(0, 70) || 'resume'
    : '';
  const base = resolve(
    outDir,
    `${generic ? genericResumeBaseName(career.basics?.name) : `resume-${slug}`}${
      nameSlug ? `.${nameSlug}` : ''
    }`,
  );
  const pdfPath = `${base}.pdf`;
  const resumePath = precursorPathFor(pdfPath);
  const tracePath = tracePathFor(resumePath);
  mkdirSync(getPrecursorDir(), { recursive: true });
  mkdirSync(getTraceDir(), { recursive: true });
  const workDir = resolve(getCacheDir(), 'tailor', slug);
  mkdirSync(workDir, { recursive: true });
  const htmlPath = resolve(workDir, 'measure.html');

  const candidates = loadCandidates(career, job);
  if (candidates.length === 0 && !hasProjectCache()) {
    console.warn(
      'dossier: no project metadata cached; run `dossier sync github` or `dossier sync local` to include repositories.',
    );
  }

  console.log(
    `dossier: ${job.company ? `${job.company} — ` : ''}${job.title}`,
  );
  console.log(
    `dossier: output ${displayPath(
      options.noRender ? resumePath : pdfPath,
    )}`,
  );

  prepareAgents();

  const shouldPrompt = options.prompt ?? true;
  const shouldPreflight = options.preflight ?? true;
  if (
    shouldRunGapPreflight({
      generic,
      preflight: shouldPreflight,
      prompt: shouldPrompt,
      interactive: isInteractive(),
    })
  ) {
    await runGapPreflight({
      career,
      job,
      slug,
      candidates,
      base,
      options,
    });
  }

  const prompt = buildTailorPrompt({ career, job, slug, candidates });
  if (options.debug) {
    writeRunLog(base, '.prompt.txt', prompt);
  }

  let generated;
  try {
    generated = runAgentWithSpinner({
      prompt,
      agent: 'dossier-tailor',
      title: `Tailor: ${slug}`,
      timeout: options.timeout ?? 10 * 60 * 1000,
      cwd: getRuntimeDir(),
      provider: options.provider,
      model: options.model,
      accept: (value) => {
        if (
          !value ||
          typeof value.resume !== 'object' ||
          value.resume === null ||
          typeof value.trace !== 'object' ||
          value.trace === null
        ) {
          return false;
        }
        const draft = value as unknown as TailoredDraft;
        normalizeTraceEvidence(draft, career, candidates);
        fillProjectBulletTrace(draft);
        return hasTraceCoverage(draft.resume, draft.trace);
      },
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

  let draft = generated.output as unknown as TailoredDraft;
  if (!draft.resume || typeof draft.resume !== 'object') {
    throw new Error('Model response is missing the "resume" object.');
  }
  if (!draft.trace || typeof draft.trace !== 'object') {
    throw new Error('Model response is missing the "trace" object.');
  }

  normalizeTraceEvidence(draft, career, candidates);
  if (generic) {
    draft.trace.requirements = [];
    draft.trace.gaps = [];
  }

  if (!draft.resume.$schema) {
    draft.resume.$schema =
      'https://raw.githubusercontent.com/jsonresume/resume-schema/master/schema.json';
  }
  normalizeNumberSpacing(draft.resume);
  normalizeThemePunctuation(draft.resume);
  const basicsChange = applyBasicsUrlPolicy(draft.resume, career);
  if (basicsChange) console.log(`dossier: ${basicsChange}`);
  const removedSkills = filterExcludedSkills(draft.resume, career);
  if (removedSkills.length > 0) {
    console.log(
      `dossier: removed vague skills: ${removedSkills.join(', ')}`,
    );
  }
  const addedSkills = ensureConfirmedSkills(draft.resume, career);
  if (addedSkills.length > 0) {
    console.log(
      `dossier: ${styles.info('[info]')} added confirmed skills: ${addedSkills.join(', ')}`,
    );
  }

  writeResumeFiles(resumePath, tracePath, draft.resume, draft.trace);

  const initialVerification = await verifyTailoredResume({
    resume: draft.resume,
    trace: draft.trace,
    career,
    candidates,
    checkStyle: false,
  });
  if (initialVerification.errors.length > 0) {
    const logPath = writeRunLog(
      base,
      '.opencode-output.jsonl',
      generated.raw || '',
    );
    for (const error of initialVerification.errors) {
      console.error(`  error: ${error}`);
    }
    throw new Error(
      `Resume failed verification. Files are preserved at ${resumePath} and ${tracePath}. Raw output saved to ${logPath}.`,
    );
  }

  const providerLabel = generated.model
    ? `${generated.provider.label} (${generated.model})`
    : `${generated.provider.label} (default model)`;
  console.log(`dossier: draft from ${providerLabel}`);

  if (options.audit !== false && isInteractive()) {
    const audited = await runAudit({
      career,
      job,
      slug,
      candidates,
      draft,
      base,
      options,
    });
    if (audited) {
      draft = audited;
      writeResumeFiles(resumePath, tracePath, draft.resume, draft.trace);
    }
  }

  if (!options.noRender) {
    let measurer: PageMeasurer | null = null;
    try {
      measurer = await withSpinnerAsync('Starting PDF renderer...', () =>
        createPageMeasurer(),
      );
      await ensureOnePage({
        resume: draft.resume,
        trace: draft.trace,
        resumePath,
        tracePath,
        pdfPath,
        htmlPath,
        theme,
        career,
        measurer,
      });
    } finally {
      if (measurer) await measurer.close();
      rmSync(htmlPath, { force: true });
    }
    console.log('dossier: PDF is 1 page');
  }

  const finalVerification = await verifyTailoredResume({
    resume: draft.resume,
    trace: draft.trace,
    career,
    candidates,
  });
  if (finalVerification.errors.length > 0) {
    for (const error of finalVerification.errors) {
      console.error(`  error: ${error}`);
    }
    throw new Error(
      `Resume failed final verification. Files are preserved at ${resumePath} and ${tracePath}.`,
    );
  }
  for (const warning of finalVerification.warnings) {
    console.warn(`dossier: warning: ${warning}`);
  }

  console.log(`dossier: resume ${resumePath}`);
  console.log(`dossier: trace ${tracePath}`);
  if (!options.noRender) {
    console.log(`dossier: saved ${displayPath(pdfPath)}`);
  }
  const unresolvedGaps = filterUnresolvedGaps(
    finalVerification.gaps,
    career.confirmed,
    career.transferable,
  );
  if (unresolvedGaps.length > 0) {
    console.log(
      'dossier: remaining gaps (the resume above was still generated):',
    );
    for (const gap of unresolvedGaps) console.log(`  - ${gap}`);
    if (shouldPrompt && isInteractive()) {
      console.log(
        `dossier: ${styles.info('[info]')} run tailor again to review them in the preflight; this resume is usable`,
      );
    }
    console.log(
      `dossier: ${styles.ok('[ok]')} resume generated; remaining gaps are informational`,
    );
  }

  const shouldOpen = options.open ?? config.output.open;
  if (!options.noRender && shouldOpen) {
    if (!openFile(pdfPath)) {
      console.warn(
        `dossier: could not open the PDF preview. Open ${pdfPath} manually or pass --no-open.`,
      );
    }
  }
}

async function runGapPreflight({
  career,
  job,
  slug,
  candidates,
  base,
  options,
}: {
  career: Career;
  job: Job;
  slug: string;
  candidates: Candidate[];
  base: string;
  options: TailorRunOptions;
}): Promise<void> {
  const prompt = buildGapPrompt({ career, job, slug, candidates });
  if (options.debug) {
    writeRunLog(base, '.gap-prompt.txt', prompt);
  }

  try {
    const analysis = runAgentWithSpinner({
      prompt,
      agent: 'dossier-scout',
      title: `Gap analysis: ${slug}`,
      timeout: options.timeout ?? 10 * 60 * 1000,
      cwd: getRuntimeDir(),
      provider: options.provider,
      model: options.model,
      accept: (value) => Array.isArray(value?.gaps),
      onAttempt: ({ phase, label, reason, index, total }) => {
        if (phase !== 'failed') return;
        const next = index + 1 < total ? '; trying the next provider' : '';
        console.warn(`dossier: ${label} failed: ${reason}${next}`);
      },
    });

    if (options.debug && analysis.raw) {
      writeRunLog(base, '.gap-output.jsonl', analysis.raw);
    }

    const gaps = Array.isArray(analysis.output.gaps)
      ? analysis.output.gaps.map(String)
      : [];
    const unresolved = filterUnresolvedGaps(
      gaps,
      career.confirmed,
      career.transferable,
    );
    if (unresolved.length === 0) return;

    console.log('dossier: gaps:');
    for (const gap of unresolved) console.log(`  - ${gap}`);

    await promptForGaps({
      gaps: unresolved,
      jobSlug: slug,
      job,
      career,
      options,
    });
    attachConfirmedFacts(career);
    applyConfirmedTargets(career);
  } catch (error) {
    console.warn(
      `dossier: gap analysis failed; continuing without it: ${(error as Error).message}`,
    );
  }
}

/**
 * One interactive editorial pass over the generated draft. The auditor returns
 * findings plus a corrected draft; the user can apply it, keep the original, or
 * steer another pass.
 */
async function runAudit({
  career,
  job,
  slug,
  candidates,
  draft,
  base,
  options,
}: {
  career: Career;
  job: Job;
  slug: string;
  candidates: Candidate[];
  draft: TailoredDraft;
  base: string;
  options: TailorRunOptions;
}): Promise<TailoredDraft | null> {
  let current = draft;
  let steer = '';

  for (let round = 0; round < 3; round += 1) {
    const fallback = round === 0 ? null : current;
    const prompt = buildAuditPrompt({
      career,
      job,
      slug,
      resume: current.resume,
      trace: current.trace,
      steer,
    });
    if (options.debug) {
      writeRunLog(base, `.audit-prompt-${round + 1}.txt`, prompt);
    }

    let result;
    try {
      result = runAgentWithSpinner({
        prompt,
        agent: 'dossier-auditor',
        title: `Audit: ${slug}`,
        timeout: options.timeout ?? 10 * 60 * 1000,
        cwd: getRuntimeDir(),
        provider: options.provider,
        model: options.model,
        accept: (value) =>
          Array.isArray(value?.findings) &&
          typeof value?.resume === 'object' &&
          value?.resume !== null &&
          typeof value?.trace === 'object' &&
          value?.trace !== null,
      });
    } catch (error) {
      console.warn(
        `dossier: audit failed; keeping the current draft: ${(error as Error).message}`,
      );
      return fallback;
    }

    if (options.debug && result.raw) {
      writeRunLog(base, `.audit-output-${round + 1}.jsonl`, result.raw);
    }

    const audit = result.output as AuditDraft;
    const findings: AuditFinding[] = (
      Array.isArray(audit.findings) ? audit.findings : []
    ).map((finding) =>
      typeof finding === 'string' ? { issue: finding } : finding,
    );
    if (findings.length === 0) {
      if (round === 0) {
        console.log(`dossier: ${styles.ok('[ok]')} audit found no issues`);
      } else {
        console.log(
          `dossier: ${styles.info('[info]')} audit found no further issues; keeping the last edits`,
        );
      }
      return fallback;
    }

    const candidate: TailoredDraft = {
      resume: audit.resume as Resume,
      trace: audit.trace as Trace,
    };
    printAuditFindings(findings, candidate.resume);
    if (!candidate.resume.$schema) {
      candidate.resume.$schema =
        'https://raw.githubusercontent.com/jsonresume/resume-schema/master/schema.json';
    }
    normalizeNumberSpacing(candidate.resume);
    normalizeThemePunctuation(candidate.resume);
    normalizeTraceEvidence(candidate, career, candidates);

    const check = await verifyTailoredResume({
      resume: candidate.resume,
      trace: candidate.trace,
      career,
      candidates,
      checkStyle: false,
    });
    if (check.errors.length > 0) {
      console.warn(
        'dossier: audit edits failed verification; keeping the current draft',
      );
      for (const error of check.errors) console.warn(`  ${error}`);
      return fallback;
    }

    const choice = await select({
      message: 'Audit changes',
      choices: [
        {
          name: `Apply ${findings.length} ${findings.length === 1 ? 'fix' : 'fixes'}`,
          value: 'apply',
        },
        { name: 'Steer the auditor', value: 'steer' },
        { name: 'Keep the current draft', value: 'keep' },
      ],
      default: 'apply',
      pageSize: 5,
    });
    if (choice === 'apply') {
      console.log(`dossier: ${styles.ok('[ok]')} applied audit edits`);
      return candidate;
    }
    if (choice === 'keep') return fallback;

    steer = (
      await input({
        message: 'What should the auditor change?',
        validate: (value) =>
          value.trim().length > 0 || 'Enter a steer or choose Keep.',
      })
    ).trim();
    current = candidate;
  }

  return current === draft ? null : current;
}

function printAuditFindings(findings: AuditFinding[], resume: Resume): void {
  const width = Math.max(
    60,
    Math.min((process.stdout as { columns?: number }).columns ?? 100, 100),
  );
  const rank = new Map([
    ['high', 0],
    ['medium', 1],
    ['low', 2],
  ]);
  const sorted = [...findings].sort(
    (a, b) =>
      (rank.get(String(a.severity).toLowerCase()) ?? 3) -
      (rank.get(String(b.severity).toLowerCase()) ?? 3),
  );
  const counts = new Map<string, number>();
  for (const finding of findings) {
    const severity = String(finding.severity ?? '').toLowerCase() || 'note';
    counts.set(severity, (counts.get(severity) ?? 0) + 1);
  }
  const summary = [...counts]
    .sort(([a], [b]) => (rank.get(a) ?? 3) - (rank.get(b) ?? 3))
    .map(([severity, count]) => `${count} ${severity}`)
    .join(', ');
  console.log(
    `dossier: ${styles.heading('audit findings')}: ${findings.length}${
      summary ? ` ${styles.muted(`(${summary})`)}` : ''
    }`,
  );

  const indent = '     ';
  for (const [index, finding] of sorted.entries()) {
    const where = findingLocation(finding.path, resume);
    const title = where ? ` ${styles.label(where)}` : '';
    const number = pc.bold(pc.cyan(`${index + 1}.`));
    console.log('');
    console.log(`  ${number} ${severityBadge(finding.severity)}${title}`);
    for (const line of wrapText(finding.issue ?? '', width - indent.length)) {
      if (line) console.log(`${indent}${line}`);
    }
    if (finding.fix) {
      const prefix = pc.bold(pc.cyan('Fix:'));
      const lines = wrapText(finding.fix, width - indent.length - 5);
      for (const [lineIndex, line] of lines.entries()) {
        console.log(
          lineIndex === 0
            ? `${indent}${prefix} ${line}`
            : `${indent}     ${line}`,
        );
      }
    }
  }
  console.log('');
}

function severityBadge(severity: string | undefined): string {
  const value = String(severity ?? '').toLowerCase();
  if (value === 'high') return pc.bold(pc.red('[high]'));
  if (value === 'medium') return pc.bold(pc.yellow('[medium]'));
  if (value === 'low') return pc.bold(pc.cyan('[low]'));
  return value ? pc.bold(`[${value}]`) : '';
}

interface PendingGap {
  gap: string;
  target: string;
  description?: string;
  skills?: string[];
}

async function promptForGaps({
  gaps,
  jobSlug,
  job,
  career,
  options,
}: {
  gaps: string[];
  jobSlug: string;
  job: Job;
  career: Career;
  options: TailorRunOptions;
}): Promise<void> {
  try {
    const selected = await checkbox({
      message: 'Select gaps that are actually supported by your experience',
      choices: gaps.map((gap) => ({ name: gap, value: gap })),
      pageSize: 10,
      required: false,
    });

    if (selected.length === 0) {
      console.log(`dossier: ${styles.info('[info]')} no gaps saved`);
      return;
    }

    const choices = targetChoices(career);
    const pending: PendingGap[] = [];
    for (const gap of selected) {
      const target = await select({
        message: `Where should "${shorten(gap)}" go?`,
        choices,
        default: 'skills',
      });
      if (target === 'acknowledged') {
        pending.push({ gap, target });
        continue;
      }
      if (target === 'skills') {
        const answer = await input({
          message: `Skills to add for "${shorten(gap)}"`,
          default: suggestSkillKeywords(gap).join(', '),
        });
        pending.push({
          gap,
          target,
          skills: answer
            .split(',')
            .map((skill) => skill.trim())
            .filter(Boolean),
        });
        continue;
      }

      const description = await input({
        message: `What did you actually do for "${shorten(gap)}"? (leave blank to write the claim yourself)`,
        default: '',
      });
      if (isSkipInstruction(description)) {
        pending.push({ gap, target: 'acknowledged' });
        continue;
      }
      pending.push({ gap, target, description: description.trim() });
    }

    const bulletItems = pending
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => item.target !== 'skills' && item.description);
    const optionsByIndex =
      bulletItems.length > 0
        ? await generateBulletOptions({
            career,
            job,
            items: bulletItems,
            options,
          })
        : new Map<number, string[]>();

    const inputs: Array<{
      text: string;
      requirement?: string;
      description?: string;
      target: string;
      skills?: string[];
    }> = [];

    for (const [index, item] of pending.entries()) {
      if (item.target === 'skills' || item.target === 'acknowledged') {
        inputs.push({
          text: item.gap,
          requirement: item.gap,
          description: item.description,
          target: item.target,
          skills: item.skills,
        });
        continue;
      }

      const bulletOptions = optionsByIndex.get(index) ?? [];
      let text = item.description || cleanClaim(item.gap);
      if (bulletOptions.length > 0) {
        const choice = await chooseBullet(
          bulletOptions,
          targetLabel(item.target, career),
        );
        if (choice === 'edit') {
          const edited = await input({
            message: 'Edit the bullet:',
            default: bulletOptions[0] ?? text,
          });
          text = edited.trim() || bulletOptions[0] || text;
        } else if (choice === 'description') {
          text = item.description || text;
        } else {
          const optionIndex = Number(choice.slice('option-'.length));
          text = bulletOptions[optionIndex] ?? bulletOptions[0] ?? text;
        }
      } else {
        const answer = await input({
          message: `Claim to add under ${targetLabel(item.target, career)} (rewrite as your experience):`,
          default: text,
        });
        text = answer.trim() || text;
      }

      inputs.push({
        text,
        requirement: item.gap,
        description: item.description,
        target: item.target,
      });
    }

    const result = addConfirmedGaps(inputs, { job: jobSlug });
    if (result.added.length === 0) {
      console.log(
        `dossier: ${styles.info('[info]')} selected gaps were already saved`,
      );
      return;
    }

    console.log(
      `dossier: ${styles.ok('[ok]')} saved ${result.added.length} confirmed fact(s) to ${displayPath(result.path)}`,
    );
    for (const fact of result.added) {
      console.log(
        `  ${styles.muted(fact.text)} ${styles.muted('→')} ${targetLabel(fact.target, career)}`,
      );
    }
    console.log(
      `dossier: ${styles.info('[info]')} building the resume with these facts`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/force closed|cancel/i.test(message)) {
      console.log(`dossier: ${styles.muted('gap review skipped')}`);
    } else {
      console.warn(`dossier: could not save gaps: ${message}`);
    }
  }
}

async function generateBulletOptions({
  career,
  job,
  items,
  options,
}: {
  career: Career;
  job: Job;
  items: Array<{ item: PendingGap; index: number }>;
  options: TailorRunOptions;
}): Promise<Map<number, string[]>> {
  const prompt = buildBulletPrompt({
    career,
    job,
    items: items.map(({ item, index }) => ({
      index,
      requirement: item.gap,
      target: item.target,
      description: item.description ?? '',
      context: targetContext(career, item.target),
    })),
  });

  try {
    const result = runAgentWithSpinner({
      prompt,
      agent: 'dossier-bullet-writer',
      title: 'Bullet options',
      timeout: options.timeout ?? 10 * 60 * 1000,
      cwd: getRuntimeDir(),
      provider: options.provider,
      model: options.model,
      accept: (value) => Array.isArray(value?.bullets),
    });
    const entries = Array.isArray(result.output.bullets)
      ? result.output.bullets
      : [];
    const resultOptions = new Map<number, string[]>();
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const record = entry as { index?: unknown; options?: unknown };
      const index = Number(record.index);
      if (!Number.isInteger(index)) continue;
      const values = Array.isArray(record.options)
        ? record.options.map(String).map((value) => value.trim()).filter(Boolean)
        : [];
      if (values.length > 0) resultOptions.set(index, values.slice(0, 3));
    }
    return resultOptions;
  } catch (error) {
    console.warn(
      `dossier: bullet generation failed; using manual claims: ${(error as Error).message}`,
    );
    return new Map();
  }
}

function targetContext(career: Career, target: string): unknown {
  if (target.startsWith('role:')) {
    const id = target.slice('role:'.length);
    const role = career.roles.find((entry) => entry.id === id);
    if (!role) return null;
    return {
      kind: 'role',
      company: role.company,
      position: role.position,
      summary: role.summary,
      skills: [...new Set(role.achievements.flatMap((entry) => entry.skills ?? []))],
      highlights: role.achievements
        .filter((entry) => !String(entry.id).startsWith('confirmed:'))
        .map((entry) => entry.text),
    };
  }

  if (target.startsWith('project:')) {
    const id = target.slice('project:'.length);
    const project = career.projects.find((entry) => entry.id === id);
    if (!project) return null;
    return {
      kind: 'project',
      name: project.name,
      description: project.description,
      skills: project.skills,
      highlights: project.highlights.map((entry) => entry.text),
    };
  }

  if (target === 'summary') {
    return { kind: 'summary', summary: career.summary };
  }

  return null;
}

async function chooseBullet(
  options: string[],
  target: string,
): Promise<string> {
  if (process.env.DOSSIER_SIMPLE_PROMPTS === '1') {
    return numberedBulletChoice(options, target);
  }

  await drainStdin();
  return select({
    message: `Choose a bullet for ${target}`,
    choices: [
      ...options.map((option, index) => ({
        name: option,
        value: `option-${index}`,
      })),
      { name: 'Edit my own', value: 'edit' },
      { name: 'Use my description as written', value: 'description' },
    ],
    pageSize: 10,
  });
}

async function numberedBulletChoice(
  options: string[],
  target: string,
): Promise<string> {
  console.log(
    `dossier: ${styles.info('[info]')} bullets for ${target}:`,
  );
  options.forEach((option, index) => {
    console.log(`  ${styles.label(String(index + 1))}. ${option}`);
  });
  console.log(`  ${styles.label('e')}. Edit my own`);
  console.log(`  ${styles.label('d')}. Use my description as written`);

  const choice = (
    await input({
      message: `Choose a bullet [1-${options.length}, e, d]`,
      default: '1',
    })
  )
    .trim()
    .toLowerCase();
  if (choice === 'e' || choice === 'edit') return 'edit';
  if (choice === 'd' || choice === 'description') return 'description';

  const index = Number(choice) - 1;
  return options[index] === undefined ? 'option-0' : `option-${index}`;
}

/**
 * Inquirer's prompts own stdin. A long model call can leave buffered keys or a
 * paused stream behind, which makes the next select echo arrow-key escape
 * sequences instead of navigating. Drain and yield before handing stdin back.
 */
async function drainStdin(): Promise<void> {
  if (!process.stdin.isTTY) return;
  try {
    process.stdin.resume();
    while (process.stdin.read() !== null) {
      // Discard keys typed while the model call was running.
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  } catch {
    // Best effort; the prompt will still run.
  }
}

function targetChoices(
  career: Career,
): Array<{ name: string; value: string }> {
  const choices = [
    { name: 'Skills only', value: 'skills' },
    {
      name: 'Acknowledge only — already covered, no new bullet',
      value: 'acknowledged',
    },
    { name: 'Summary / framing', value: 'summary' },
  ];
  for (const role of career.roles) {
    choices.push({
      name: `Role: ${role.company ?? role.id}`,
      value: `role:${role.id}`,
    });
  }
  for (const project of career.projects) {
    if (!project.id) continue;
    choices.push({
      name: `Project: ${project.name ?? project.id}`,
      value: `project:${project.id}`,
    });
  }
  return choices;
}

function targetLabel(target: string, career: Career): string {
  if (target === 'skills') return 'Skills';
  if (target === 'summary') return 'Summary';
  if (target === 'acknowledged') return 'Acknowledged only';
  if (target.startsWith('role:')) {
    const id = target.slice('role:'.length);
    const role = career.roles.find((entry) => entry.id === id);
    return role ? `Role: ${role.company ?? role.id}` : target;
  }
  if (target.startsWith('project:')) {
    const id = target.slice('project:'.length);
    const project = career.projects.find((entry) => entry.id === id);
    return project ? `Project: ${project.name ?? project.id}` : target;
  }
  return target;
}

function shorten(value: string, length = 80): string {
  const text = value.trim();
  return text.length > length ? `${text.slice(0, length - 3)}...` : text;
}

function cleanClaim(value: string): string {
  let text = value.replace(/\s+[—–-]\s+.*$/, '').trim();
  text = text.replace(
    /^(?:experience (?:with|building|in|designing|developing)|familiarity with|strong |track record of|high agency:\s*)/i,
    '',
  );
  text = text.replace(/\s+experience$/i, '').trim();
  if (!text) return value;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

function isInteractive(): boolean {
  return Boolean(process.stdin.isTTY && process.stdout.isTTY);
}

async function applyFontOverride(
  measurer: PageMeasurer,
  htmlPath: string,
): Promise<void> {
  const stack = await measurer.fontFamily(htmlPath);
  const override = await resolveFontOverride(stack, (message) =>
    console.log(`dossier: ${message}`),
  );
  if (!override) return;
  console.warn(
    `dossier: warning: theme font "${override.requested}" resolves to "${override.resolved}", which draws symbols instead of letters`,
  );
  console.warn(
    'dossier: using the fallback serif for the PDF; install a serif font (e.g. fonts-liberation) to use the theme font',
  );
  measurer.setExtraCss(override.css);
}

async function ensureOnePage({
  resume,
  trace,
  resumePath,
  tracePath,
  pdfPath,
  htmlPath,
  theme,
  career,
  measurer,
}: {
  resume: Resume;
  trace: Trace;
  resumePath: string;
  tracePath: string;
  pdfPath: string;
  htmlPath: string;
  theme: string;
  career: Career;
  measurer: PageMeasurer;
}): Promise<void> {
  writeResumeFiles(resumePath, tracePath, resume, trace);
  renderHtml(resumePath, htmlPath, theme);
  await applyFontOverride(measurer, htmlPath);
  let height = await measurer.measure(htmlPath);
  console.log(
    `dossier: draft fill ${Math.round(height)}px (page ${PAGE_CONTENT_HEIGHT}px)`,
  );

  let pages: number | null = null;
  if (height <= PAGE_CONTENT_HEIGHT) {
    await measurer.renderPdf(htmlPath, pdfPath);
    pages = await getPdfPageCount(pdfPath);
    if (pages === 1) {
      await ensureFilled({
        resume,
        trace,
        resumePath,
        tracePath,
        pdfPath,
        htmlPath,
        theme,
        career,
        measurer,
        height,
      });
      return;
    }
    console.log(
      `dossier: HTML fits but PDF is ${pages} pages; trimming further`,
    );
  } else {
    console.log(
      `dossier: draft is over one page (${Math.round(height)}px); trimming`,
    );
  }

  for (let level = 0; level < TRIM_PLANS.length; level += 1) {
    if (!trimResume(resume, trace, level)) continue;

    writeResumeFiles(resumePath, tracePath, resume, trace);
    renderHtml(resumePath, htmlPath, theme);
    height = await measurer.measure(htmlPath);
    if (height > PAGE_CONTENT_HEIGHT) {
      console.log(
        `dossier: trim attempt ${level + 1}: ${Math.round(height)}px; still too tall`,
      );
      continue;
    }

    await measurer.renderPdf(htmlPath, pdfPath);
    pages = await getPdfPageCount(pdfPath);
    if (pages === 1) {
      console.log('dossier: PDF now fits on one page');
      await ensureFilled({
        resume,
        trace,
        resumePath,
        tracePath,
        pdfPath,
        htmlPath,
        theme,
        career,
        measurer,
        height,
      });
      return;
    }
    console.log(
      `dossier: trim attempt ${level + 1}: HTML fits but PDF is ${pages} pages`,
    );
  }

  throw new Error(
    pages == null
      ? `Resume is still too tall after trimming. Files are preserved at ${resumePath} and ${tracePath}.`
      : `PDF is still ${pages} pages after trimming. Files are preserved at ${resumePath} and ${tracePath}.`,
  );
}

async function ensureFilled({
  resume,
  trace,
  resumePath,
  tracePath,
  pdfPath,
  htmlPath,
  theme,
  career,
  measurer,
  height: initialHeight,
}: {
  resume: Resume;
  trace: Trace;
  resumePath: string;
  tracePath: string;
  pdfPath: string;
  htmlPath: string;
  theme: string;
  career: Career;
  measurer: PageMeasurer;
  height: number;
}): Promise<void> {
  let height = initialHeight;
  console.log(
    `dossier: content fill ${Math.round(height)}px (minimum ${MIN_FILL_HEIGHT}px, page ${PAGE_CONTENT_HEIGHT}px)`,
  );
  if (height >= MIN_FILL_HEIGHT) return;

  const unused = collectUnusedAchievements(career, trace);
  console.log(
    `dossier: page is sparse; trying ${unused.length} unused achievement(s)`,
  );

  for (const candidate of unused) {
    const insertion = appendAchievement(resume, trace, candidate);
    if (!insertion) continue;

    writeResumeFiles(resumePath, tracePath, resume, trace);
    renderHtml(resumePath, htmlPath, theme);
    const next = await measurer.measure(htmlPath);

    if (next > PAGE_CONTENT_HEIGHT) {
      removeLastHighlight(resume, trace, insertion.index);
      writeResumeFiles(resumePath, tracePath, resume, trace);
      continue;
    }

    height = next;
    console.log(
      `dossier: added ${candidate.achievement.id}; fill ${Math.round(height)}px`,
    );
    if (height >= MIN_FILL_HEIGHT) break;
  }

  if (height < MIN_FILL_HEIGHT) {
    await measurer.renderPdf(htmlPath, pdfPath);
    throw new Error(
      `PDF fits on one page but is too sparse (${Math.round(height)}px; minimum ${MIN_FILL_HEIGHT}px). Add more achievements to career.yml. Files are preserved at ${resumePath} and ${tracePath}.`,
    );
  }

  await measurer.renderPdf(htmlPath, pdfPath);
  const pages = await getPdfPageCount(pdfPath);
  if (pages !== 1) {
    throw new Error(
      `PDF is ${pages} pages after filling. Files are preserved at ${resumePath} and ${tracePath}.`,
    );
  }
}

function writeResumeFiles(
  resumePath: string,
  tracePath: string,
  resume: Resume,
  trace: Trace,
): void {
  writeFileSync(resumePath, `${JSON.stringify(resume, null, '\t')}\n`);
  writeFileSync(tracePath, `${JSON.stringify(trace, null, '\t')}\n`);
}
