import { randomUUID } from 'node:crypto';
import { getApiKey } from '../config/auth.js';
import { extractJson } from './json.js';
import type { AgentRun, AgentSpec, LlmStats } from './runner.js';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/responses';
const OPENCODE_BASE = 'https://opencode.ai/inference';
const MAX_OUTPUT_TOKENS = 32_000;
const MAX_TOOL_CALLS = 8;
const REASONING_LEVELS = new Set([
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
]);

type DirectProvider = 'openrouter' | 'opencode-go' | 'opencode';

interface DirectTarget {
  provider: DirectProvider;
  model: string;
  reasoning?: string;
}

export async function runDirect(spec: AgentSpec): Promise<AgentRun> {
  const target = parseDirectModel(spec.model);
  if (!target) {
    return failure(
      'Direct mode needs a provider-qualified model such as openrouter/... or opencode-go/....',
    );
  }
  if (target.provider === 'openrouter') {
    return runOpenRouter(spec, target);
  }
  return runOpenCode(spec, target);
}

export function parseDirectModel(model: string | null): DirectTarget | null {
  const value = String(model ?? '').trim();
  const slash = value.indexOf('/');
  if (slash <= 0) return null;

  const provider = value.slice(0, slash);
  if (
    provider !== 'openrouter' &&
    provider !== 'opencode-go' &&
    provider !== 'opencode'
  ) {
    return null;
  }

  let id = value.slice(slash + 1);
  let reasoning: string | undefined;
  const hash = id.lastIndexOf('#');
  if (hash !== -1) {
    reasoning = id.slice(hash + 1).trim().toLowerCase() || undefined;
    id = id.slice(0, hash);
  }
  return id ? { provider, model: id, reasoning } : null;
}

async function runOpenRouter(
  spec: AgentSpec,
  target: DirectTarget,
): Promise<AgentRun> {
  const key = getApiKey('openrouter');
  if (!key) {
    return failure('OPENROUTER_API_KEY is not set.');
  }

  const tools = openRouterTools(spec.tools);
  const body: Record<string, unknown> = {
    model: target.model,
    input: spec.prompt,
    max_output_tokens: MAX_OUTPUT_TOKENS,
  };
  if (spec.systemPrompt) body.instructions = spec.systemPrompt;
  if (target.reasoning && REASONING_LEVELS.has(target.reasoning)) {
    body.reasoning = { effort: target.reasoning };
  }
  if (tools.length > 0) {
    body.tools = tools;
    body.max_tool_calls = MAX_TOOL_CALLS;
  }

  const result = await postJson(
    OPENROUTER_URL,
    {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      'X-Title': 'Dossier',
      'HTTP-Referer': 'https://github.com/rwendell/dossier',
    },
    body,
    spec.timeout,
    'OpenRouter',
  );
  if (!result.ok) {
    return {
      stdout: result.raw,
      stderr: result.failure,
      status: 0,
      output: null,
      stats: null,
      failure: result.failure,
    };
  }

  const json = result.json;
  const text = openRouterText(json);
  const output = text ? extractJson(text) : null;
  const stats = openRouterStats(json.usage);
  return {
    stdout: result.raw,
    stderr: '',
    status: 0,
    output,
    stats,
    failure: output ? undefined : 'OpenRouter returned no JSON object.',
  };
}

async function runOpenCode(
  spec: AgentSpec,
  target: DirectTarget,
): Promise<AgentRun> {
  const key = getApiKey('opencode');
  if (!key) {
    return failure('OPENCODE_API_KEY is not set.');
  }
  if (spec.tools && spec.tools.length > 0) {
    return failure(
      'OpenCode Go direct has no web tools. Use OpenRouter for agents that search or fetch.',
    );
  }

  const base =
    target.provider === 'opencode-go'
      ? `${OPENCODE_BASE}/go`
      : OPENCODE_BASE;
  const body: Record<string, unknown> = {
    model: target.model,
    messages: [
      { role: 'system', content: spec.systemPrompt },
      { role: 'user', content: spec.prompt },
    ],
    max_tokens: MAX_OUTPUT_TOKENS,
    stream: false,
  };
  if (target.reasoning && REASONING_LEVELS.has(target.reasoning)) {
    body.reasoning_effort = target.reasoning;
  }

  const result = await postJson(
    `${base}/openai/v1/chat/completions`,
    {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      'User-Agent': 'dossier',
      'x-opencode-session': `ses_${randomUUID().replace(/-/g, '')}`,
    },
    body,
    spec.timeout,
    'OpenCode',
  );
  if (!result.ok) {
    return {
      stdout: result.raw,
      stderr: result.failure,
      status: 0,
      output: null,
      stats: null,
      failure: result.failure,
    };
  }

  const json = result.json;
  const text = chatText(json);
  const output = text ? extractJson(text) : null;
  const stats = chatStats(json.usage);
  return {
    stdout: result.raw,
    stderr: '',
    status: 0,
    output,
    stats,
    failure: output ? undefined : 'OpenCode returned no JSON object.',
  };
}

function openRouterTools(tools: string[] | null): Record<string, unknown>[] {
  if (!tools || tools.length === 0) return [];
  const result: Record<string, unknown>[] = [];
  if (tools.includes('web_search')) {
    result.push({
      type: 'openrouter:web_search',
      parameters: {
        max_results: 5,
        max_uses: 4,
        search_context_size: 'medium',
      },
    });
  }
  if (tools.includes('web_fetch')) {
    result.push({
      type: 'openrouter:web_fetch',
      parameters: { max_uses: 4, max_content_tokens: 50_000 },
    });
  }
  return result;
}

function openRouterText(json: Record<string, unknown>): string {
  const output = Array.isArray(json.output) ? json.output : [];
  for (let index = output.length - 1; index >= 0; index -= 1) {
    const item = asRecord(output[index]);
    if (!item || item.type !== 'message') continue;
    const content = Array.isArray(item.content) ? item.content : [];
    const parts: string[] = [];
    for (const rawPart of content) {
      const part = asRecord(rawPart);
      if (part?.type === 'output_text' && typeof part.text === 'string') {
        parts.push(part.text);
      }
    }
    const text = parts.join('');
    if (text) return text;
  }
  return '';
}

function openRouterStats(value: unknown): LlmStats | null {
  const usage = asRecord(value);
  if (!usage) return null;
  const details = asRecord(usage.output_tokens_details);
  return {
    cost: number(usage.cost),
    input: number(usage.input_tokens),
    output: number(usage.output_tokens),
    reasoning: number(details?.reasoning_tokens),
  };
}

function chatText(json: Record<string, unknown>): string {
  const choices = Array.isArray(json.choices) ? json.choices : [];
  const choice = asRecord(choices[0]);
  const message = asRecord(choice?.message);
  const content = message?.content;
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts: string[] = [];
  for (const rawPart of content) {
    const part = asRecord(rawPart);
    if (part?.type === 'text' && typeof part.text === 'string') {
      parts.push(part.text);
    }
  }
  return parts.join('');
}

function chatStats(value: unknown): LlmStats | null {
  const usage = asRecord(value);
  if (!usage) return null;
  const details = asRecord(usage.completion_tokens_details);
  return {
    cost: number(usage.cost),
    input: number(usage.prompt_tokens),
    output: number(usage.completion_tokens),
    reasoning: number(details?.reasoning_tokens),
  };
}

interface JsonPostSuccess {
  ok: true;
  raw: string;
  json: Record<string, unknown>;
}

interface JsonPostFailure {
  ok: false;
  raw: string;
  failure: string;
}

type JsonPostResult = JsonPostSuccess | JsonPostFailure;

type AttemptResult =
  | JsonPostSuccess
  | (JsonPostFailure & { retryable?: boolean });

const MAX_ATTEMPTS = 3;
const RETRY_BASE_MS = 500;

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
  timeout: number,
  label: string,
): Promise<JsonPostResult> {
  let lastRaw = '';
  let lastFailure = '';
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const result = await postOnce(url, headers, body, timeout, label);
    lastRaw = result.raw;
    if (result.ok) return result;
    lastFailure = result.failure;
    if (!result.retryable || attempt === MAX_ATTEMPTS - 1) break;
    await sleep(RETRY_BASE_MS * (attempt + 1));
  }
  return { ok: false, raw: lastRaw, failure: lastFailure };
}

async function postOnce(
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
  timeout: number,
  label: string,
): Promise<AttemptResult> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
  } catch (error) {
    const message = (error as Error).message ?? String(error);
    if ((error as Error).name === 'TimeoutError' || /aborted/i.test(message)) {
      return {
        ok: false,
        raw: '',
        failure: `timed out after ${Math.round(timeout / 1000)}s`,
      };
    }
    return {
      ok: false,
      raw: '',
      failure: `${label} request failed: ${message}`,
      retryable: true,
    };
  }

  let raw: string;
  try {
    raw = await response.text();
  } catch (error) {
    const message = (error as Error).message ?? String(error);
    if (/aborted/i.test(message)) {
      return {
        ok: false,
        raw: '',
        failure: `timed out after ${Math.round(timeout / 1000)}s`,
      };
    }
    return {
      ok: false,
      raw: '',
      failure: `${label} response failed: ${message}`,
      retryable: true,
    };
  }
  let json: Record<string, unknown> | null = null;
  try {
    json = asRecord(JSON.parse(raw));
  } catch {
    // Keep the raw body for the error path.
  }

  if (!response.ok) {
    const detail = errorMessage(json) || raw.slice(0, 1200);
    return {
      ok: false,
      raw,
      failure: `${label} ${response.status}: ${detail}`,
      retryable: response.status === 429 || response.status >= 500,
    };
  }
  if (!json) {
    return {
      ok: false,
      raw,
      failure: `${label} returned a non-JSON response.`,
    };
  }
  if (json.error) {
    return {
      ok: false,
      raw,
      failure: `${label}: ${errorMessage(json) || 'request failed'}`,
    };
  }
  return { ok: true, raw, json };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorMessage(json: Record<string, unknown> | null): string {
  const error = asRecord(json?.error);
  if (error && typeof error.message === 'string') return error.message;
  return '';
}

function failure(message: string): AgentRun {
  return {
    stdout: '',
    stderr: message,
    status: 0,
    output: null,
    stats: null,
    failure: message,
  };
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
