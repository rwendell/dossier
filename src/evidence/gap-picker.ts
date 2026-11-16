import { checkbox, input, select } from '@inquirer/prompts';
import type { Career } from '../career/schema.js';
import { displayPath, getRuntimeDir } from '../config/paths.js';
import type { Candidate } from './verify.js';
import {
  addConfirmedGaps,
  applyConfirmedTargets,
  attachConfirmedFacts,
  filterUnresolvedGaps,
  suggestSkillKeywords,
} from './confirmed.js';
import { buildGapPrompt } from '../resume/prompt.js';
import type { Job } from '../job/types.js';
import { prepareAgents } from '../llm/agents.js';
import { runAgentWithSpinner } from '../llm/providers.js';
import { styles } from '../util/style.js';
import { writeRunLog } from '../util/run-log.js';

export interface GapPreflightOptions {
  career: Career;
  job: Job;
  slug: string;
  candidates: Candidate[];
  base: string;
  provider?: string;
  model?: string;
  timeout?: number;
  debug?: boolean;
}

interface PendingGap {
  gap: string;
  target: string;
  description?: string;
  skills?: string[];
}

/**
 * Analyze a job against the fact bank and let the user save confirmed facts
 * before a proposal or answer is generated. Resume tailoring has its own
 * picker with bullet generation; prose outputs only need the claim text.
 */
export async function runGapPreflight({
  career,
  job,
  slug,
  candidates,
  base,
  provider,
  model,
  timeout,
  debug,
}: GapPreflightOptions): Promise<void> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return;

  const prompt = buildGapPrompt({ career, job, slug, candidates });
  if (debug) writeRunLog(base, '.gap-prompt.txt', prompt);

  try {
    prepareAgents();
    const analysis = runAgentWithSpinner({
      prompt,
      agent: 'dossier-scout',
      title: `Gap analysis: ${slug}`,
      timeout: timeout ?? 10 * 60 * 1000,
      cwd: getRuntimeDir(),
      provider,
      model,
      accept: (value) => Array.isArray(value?.gaps),
      onAttempt: ({ phase, label, reason, index, total }) => {
        if (phase !== 'failed') return;
        const next = index + 1 < total ? '; trying the next provider' : '';
        console.warn(`dossier: ${label} failed: ${reason}${next}`);
      },
    });

    if (debug && analysis.raw) {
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
      career,
    });

    attachConfirmedFacts(career);
    applyConfirmedTargets(career);
  } catch (error) {
    console.warn(
      `dossier: gap analysis failed; continuing without it: ${(error as Error).message}`,
    );
  }
}

async function promptForGaps({
  gaps,
  jobSlug,
  career,
}: {
  gaps: string[];
  jobSlug: string;
  career: Career;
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
        message: `What did you actually do for "${shorten(gap)}"?`,
        default: '',
      });
      pending.push({ gap, target, description: description.trim() });
    }

    const inputs: Array<{
      text: string;
      requirement?: string;
      description?: string;
      target: string;
      skills?: string[];
    }> = [];

    for (const item of pending) {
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

      const defaultText = item.description || cleanClaim(item.gap);
      const answer = await input({
        message: `Claim to add under ${targetLabel(item.target, career)} (rewrite as your experience):`,
        default: defaultText,
      });
      inputs.push({
        text: answer.trim() || defaultText,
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
      `dossier: ${styles.info('[info]')} continuing with these facts`,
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

export function targetChoices(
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

export function targetLabel(target: string, career: Career): string {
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
