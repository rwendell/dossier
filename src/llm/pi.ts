import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { getPiAgentPromptFile, getPiRuntimeDir } from '../config/paths.js';
import { extractJson } from './opencode.js';
import type { AgentSpec, HarnessRun, LlmStats } from './harness.js';

const MAX_BUFFER = 100 * 1024 * 1024;
const THINKING_LEVELS = new Set([
  'off',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
]);

export interface PiParsed {
  output: Record<string, unknown> | null;
  stats: LlmStats | null;
  failure?: string;
}

export function normalizePiModel(model: string | null): string | null {
  const value = String(model ?? '').trim();
  if (!value) return null;
  const hash = value.lastIndexOf('#');
  if (hash === -1) return value;

  const base = value.slice(0, hash);
  const variant = value.slice(hash + 1).trim().toLowerCase();
  if (!variant || variant === 'default' || !THINKING_LEVELS.has(variant)) {
    return base;
  }
  return `${base}:${variant}`;
}

export function buildPiArgs(spec: AgentSpec, promptFile: string): string[] {
  // shortcut: Pi has no step limit; the timeout bounds a run. Add a
  // turn-count abort when Dossier moves to the Pi SDK.
  const args = [
    '--mode',
    'json',
    '--no-session',
    '--no-skills',
    '--no-context-files',
    '--no-approve',
    '--no-mcp',
    '--append-system-prompt',
    promptFile,
  ];

  const model = normalizePiModel(spec.model);
  if (model) args.push('--model', model);

  if (spec.tools) {
    if (spec.tools.length === 0) args.push('--no-tools');
    else args.push('--tools', spec.tools.join(','));
  }
  return args;
}

export function runPi(spec: AgentSpec): HarnessRun {
  mkdirSync(getPiRuntimeDir(), { recursive: true });
  const promptFile = getPiAgentPromptFile(spec.agent);
  writeIfChanged(promptFile, spec.systemPrompt);

  const result = spawnSync('pi', buildPiArgs(spec, promptFile), {
    cwd: spec.cwd,
    env: { ...process.env, PWD: spec.cwd },
    input: spec.prompt,
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
    timeout: spec.timeout,
  });
  const stdout = typeof result.stdout === 'string' ? result.stdout : '';
  const parsed = parsePiRun(stdout);
  return {
    stdout,
    stderr: typeof result.stderr === 'string' ? result.stderr : '',
    status: result.status,
    error: result.error ?? undefined,
    failure: parsed.failure,
    output: parsed.output,
    stats: parsed.stats,
  };
}

export function parsePiRun(stdout: string): PiParsed {
  const texts: string[] = [];
  const stats: LlmStats = { cost: 0, input: 0, output: 0, reasoning: 0 };
  let hasStats = false;
  let failure: string | undefined;

  for (const line of stdout.split('\n')) {
    if (!line.trim()) continue;
    let event: Record<string, unknown>;
    try {
      const parsed = JSON.parse(line) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        continue;
      }
      event = parsed as Record<string, unknown>;
    } catch {
      continue;
    }

    if (event.type === 'auto_retry_end' && event.success === false) {
      failure ??= String(event.finalError ?? 'model request failed');
      continue;
    }
    if (event.type === 'agent_settled' && event.aborted === true) {
      failure ??= 'run aborted';
      continue;
    }
    if (event.type !== 'message_end') continue;

    const message = asRecord(event.message);
    if (!message || message.role !== 'assistant') continue;

    if (message.stopReason === 'error') {
      failure ??= String(message.errorMessage ?? 'model request failed');
    } else if (message.stopReason === 'aborted') {
      failure ??= 'run aborted';
    }

    const text = assistantText(message.content);
    if (text) texts.push(text);

    const usage = asRecord(message.usage);
    if (!usage) continue;
    hasStats = true;
    stats.input += number(usage.input);
    stats.output += number(usage.output);
    stats.reasoning += number(usage.reasoning);
    stats.cost +=
      typeof usage.cost === 'number'
        ? usage.cost
        : number(asRecord(usage.cost)?.total);
  }

  const candidates = [...texts].reverse();
  if (texts.length > 1) candidates.push(texts.join('\n'));
  let output: Record<string, unknown> | null = null;
  for (const candidate of candidates) {
    output = extractJson(candidate);
    if (output) break;
  }

  return { output, stats: hasStats ? stats : null, failure };
}

function assistantText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts: string[] = [];
  for (const entry of content) {
    const block = asRecord(entry);
    if (block?.type === 'text' && typeof block.text === 'string') {
      parts.push(block.text);
    }
  }
  return parts.join('');
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function number(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function writeIfChanged(path: string, content: string): void {
  if (existsSync(path) && readFileSync(path, 'utf8') === content) return;
  writeFileSync(path, content, 'utf8');
}
