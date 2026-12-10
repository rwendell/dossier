import { prepareAgents } from './agents.js';
import {
  parseOpencodeOutput,
  parseOpencodeStats,
  runOpencode,
} from './opencode.js';
import { runPi } from './pi.js';

export type HarnessName = 'opencode' | 'pi';

export interface LlmStats {
  cost: number;
  input: number;
  output: number;
  reasoning: number;
}

/**
 * One agent run. The prompt body comes from agents/<agent>.md, so the same
 * spec can be handed to any harness.
 */
export interface AgentSpec {
  agent: string;
  prompt: string;
  systemPrompt: string;
  model: string | null;
  title?: string;
  timeout: number;
  cwd: string;
  /** Pi tool names. Empty means no tools; null means the harness defaults. */
  tools: string[] | null;
  maxTurns?: number;
}

export interface HarnessRun {
  stdout: string;
  stderr: string;
  status: number | null;
  error?: Error;
  /** A harness-level failure even when the process exited 0. */
  failure?: string;
  output: Record<string, unknown> | null;
  stats: LlmStats | null;
}

export interface HarnessAdapter {
  readonly name: HarnessName;
  prepare?(cwd: string): void;
  run(spec: AgentSpec): HarnessRun;
}

let cliHarness: string | undefined;

export function setCliHarness(value: string | undefined): void {
  cliHarness = value;
}

export function resolveHarness(value?: string): HarnessName {
  const requested = String(
    value ?? cliHarness ?? process.env.DOSSIER_HARNESS ?? 'opencode',
  )
    .trim()
    .toLowerCase();
  if (requested === 'opencode' || requested === 'oc') return 'opencode';
  if (requested === 'pi') return 'pi';
  throw new Error(
    `Unknown harness "${value ?? cliHarness ?? process.env.DOSSIER_HARNESS}". Use opencode or pi.`,
  );
}

const opencodeAdapter: HarnessAdapter = {
  name: 'opencode',
  prepare() {
    prepareAgents();
  },
  run(spec) {
    const result = runOpencode({
      prompt: spec.prompt,
      agent: spec.agent,
      model: spec.model,
      title: spec.title,
      timeout: spec.timeout,
      cwd: spec.cwd,
    });
    const stdout = typeof result.stdout === 'string' ? result.stdout : '';
    return {
      stdout,
      stderr: typeof result.stderr === 'string' ? result.stderr : '',
      status: result.status,
      error: result.error ?? undefined,
      output: parseOpencodeOutput(stdout),
      stats: parseOpencodeStats(stdout),
    };
  },
};

const piAdapter: HarnessAdapter = {
  name: 'pi',
  run: runPi,
};

const adapters: Record<HarnessName, HarnessAdapter> = {
  opencode: opencodeAdapter,
  pi: piAdapter,
};

export function getHarnessAdapter(name: HarnessName): HarnessAdapter {
  return adapters[name];
}
