import { prepareAgents } from './agents.js';
import { runDirect } from './direct.js';
import {
  parseOpencodeOutput,
  parseOpencodeStats,
  runOpencode,
} from './opencode.js';
import { runPi } from './pi.js';

export type HarnessName = 'opencode' | 'pi' | 'direct';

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
  /** Tool names used by the direct and Pi backends. Empty means no tools; null means defaults. */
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
  run(spec: AgentSpec): Promise<HarnessRun>;
}

let cliHarness: string | undefined;

export function setCliHarness(value: string | undefined): void {
  cliHarness = value;
}

export function resolveHarness(value?: string): HarnessName {
  const requested = String(
    value ?? cliHarness ?? process.env.DOSSIER_HARNESS ?? 'direct',
  )
    .trim()
    .toLowerCase();
  if (requested === 'direct' || requested === 'api') return 'direct';
  if (requested === 'opencode' || requested === 'oc') return 'opencode';
  if (requested === 'pi') return 'pi';
  throw new Error(
    `Unknown harness "${value ?? cliHarness ?? process.env.DOSSIER_HARNESS}". Use direct, opencode, or pi.`,
  );
}

const opencodeAdapter: HarnessAdapter = {
  name: 'opencode',
  prepare() {
    prepareAgents();
  },
  async run(spec) {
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
  async run(spec) {
    return runPi(spec);
  },
};

const directAdapter: HarnessAdapter = {
  name: 'direct',
  run: runDirect,
};

const adapters: Record<HarnessName, HarnessAdapter> = {
  opencode: opencodeAdapter,
  pi: piAdapter,
  direct: directAdapter,
};

export function getHarnessAdapter(name: HarnessName): HarnessAdapter {
  return adapters[name];
}
