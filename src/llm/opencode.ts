import { spawnSync } from 'node:child_process';
import { reloadOpencode } from './agents.js';
import { extractJson } from './json.js';
import { opencodeEnv } from './env.js';

export { extractJson } from './json.js';

const MAX_BUFFER = 100 * 1024 * 1024;

export interface RunOpencodeOptions {
  prompt: string;
  agent: string;
  model?: string | null;
  title?: string;
  timeout: number;
  cwd: string;
}

export interface OpencodeStats {
  cost: number;
  input: number;
  output: number;
  reasoning: number;
}

export function runOpencode({
  prompt,
  agent,
  model,
  title,
  timeout,
  cwd,
}: RunOpencodeOptions): ReturnType<typeof spawnSync> {
  const options = { prompt, agent, model, title, timeout, cwd };
  let result = spawnOpencode(options);

  // The OpenCode service caches a project's agent list. If it loaded this
  // directory before the prompts were written, reload and retry. A run that
  // fails this way never reached the model, so retrying costs nothing.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (!agentMissing(result, agent)) return result;
    reloadOpencode(cwd);
    sleepSync(500 + attempt * 1000);
    result = spawnOpencode(options);
  }
  return result;
}

export function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function spawnOpencode({
  prompt,
  agent,
  model,
  title,
  timeout,
  cwd,
}: RunOpencodeOptions): ReturnType<typeof spawnSync> {
  const args = ['run', '--agent', agent, '--format', 'json'];
  if (title) args.push('--title', title);
  if (model) args.push('--model', model);
  args.push(prompt);

  return spawnSync('opencode', args, {
    cwd,
    env: opencodeEnv(cwd),
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
    timeout,
  });
}

function agentMissing(
  result: ReturnType<typeof spawnSync>,
  agent: string,
): boolean {
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  if (!output) return false;
  return (
    output.includes('AgentNotFoundError') ||
    output.includes(`Agent not found: "${agent}"`)
  );
}

export function parseOpencodeStats(stdout: string): OpencodeStats | null {
  let stats: OpencodeStats | null = null;
  for (const line of stdout.split('\n')) {
    if (!line.trim()) continue;
    try {
      const event = JSON.parse(line) as {
        type?: string;
        part?: {
          cost?: number;
          tokens?: {
            input?: number;
            output?: number;
            reasoning?: number;
          };
        };
      };
      if (event.type !== 'step_finish' || !event.part) continue;
      stats ??= { cost: 0, input: 0, output: 0, reasoning: 0 };
      stats.cost += Number(event.part.cost) || 0;
      stats.input += Number(event.part.tokens?.input) || 0;
      stats.output += Number(event.part.tokens?.output) || 0;
      stats.reasoning += Number(event.part.tokens?.reasoning) || 0;
    } catch {
      // Ignore non-JSON log lines.
    }
  }
  return stats;
}

export function parseOpencodeOutput(
  stdout: string,
): Record<string, unknown> | null {
  const texts: string[] = [];
  for (const line of stdout.split('\n')) {
    if (!line.trim()) continue;
    try {
      const event = JSON.parse(line) as {
        type?: string;
        part?: { text?: string };
      };
      if (event.type === 'text' && event.part?.text) {
        texts.push(event.part.text);
      }
    } catch {
      // Ignore non-JSON log lines.
    }
  }

  const candidates = [...texts.reverse(), stdout];
  for (const text of candidates) {
    const parsed = extractJson(text);
    if (parsed) return parsed;
  }
  return null;
}
