import { checkbox, input } from '@inquirer/prompts';
import type { Career } from '../career/schema.js';
import { displayPath, getRuntimeDir } from '../config/paths.js';
import type { Job } from '../job/types.js';
import { prepareAgents } from '../llm/agents.js';
import { runAgentWithSpinner } from '../llm/providers.js';
import { buildGapPrompt } from '../resume/prompt.js';
import { styles } from '../util/style.js';
import { writeRunLog } from '../util/run-log.js';
import type { Candidate } from './verify.js';
import {
  addConfirmedGaps,
  attachConfirmedFacts,
  filterUnresolvedGaps,
} from './confirmed.js';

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

/**
 * Analyze a job against the fact bank before a proposal or answer. Selected
 * gaps are recorded as acknowledged facts with a justification; there are no
 * resume-style role, project, summary, or skills targets in this flow.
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

    await promptForGaps({ gaps: unresolved, jobSlug: slug });
    attachConfirmedFacts(career);
  } catch (error) {
    console.warn(
      `dossier: gap analysis failed; continuing without it: ${(error as Error).message}`,
    );
  }
}

async function promptForGaps({
  gaps,
  jobSlug,
}: {
  gaps: string[];
  jobSlug: string;
}): Promise<void> {
  try {
    const selected = await checkbox({
      message: 'Select gaps to acknowledge and record context for',
      choices: gaps.map((gap) => ({ name: gap, value: gap })),
      pageSize: 10,
      required: false,
    });

    if (selected.length === 0) {
      console.log(`dossier: ${styles.info('[info]')} no gaps saved`);
      return;
    }

    const inputs: Array<{
      text: string;
      requirement: string;
      target: string;
      justification: string;
    }> = [];

    for (const gap of selected) {
      const justification = await input({
        message: `Justification for "${shorten(gap)}":`,
        validate: (value) =>
          value.trim().length > 0 || 'Enter a short justification.',
      });
      inputs.push({
        text: gap,
        requirement: gap,
        target: 'acknowledged',
        justification: justification.trim(),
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
      const context = fact.justification ? `: ${fact.justification}` : '';
      console.log(
        `  ${styles.muted(fact.text)} ${styles.muted('→')} acknowledged${context}`,
      );
    }
    console.log(
      `dossier: ${styles.info('[info]')} recorded for future gap checks`,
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

function shorten(value: string, length = 80): string {
  const text = value.trim();
  return text.length > length ? `${text.slice(0, length - 3)}...` : text;
}
