export interface LlmStats {
  cost: number;
  input: number;
  output: number;
  reasoning: number;
}

/** One agent run, independent of the model provider. */
export interface AgentSpec {
  agent: string;
  prompt: string;
  systemPrompt: string;
  model: string | null;
  title?: string;
  timeout: number;
  /** Tool names the agent may use. Empty means no tools; null means provider defaults. */
  tools: string[] | null;
}

export interface AgentRun {
  stdout: string;
  stderr: string;
  status: number | null;
  error?: Error;
  /** A failure reported by the provider even when the request returned a response. */
  failure?: string;
  output: Record<string, unknown> | null;
  stats: LlmStats | null;
}
