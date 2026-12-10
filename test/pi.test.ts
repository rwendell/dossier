import { describe, expect, it } from 'vitest';
import type { AgentSpec } from '../src/llm/harness.js';
import {
  buildPiArgs,
  normalizePiModel,
  parsePiRun,
} from '../src/llm/pi.js';

function spec(overrides: Partial<AgentSpec> = {}): AgentSpec {
  return {
    agent: 'dossier-auditor',
    prompt: 'Do the task.',
    systemPrompt: 'You are an auditor.',
    model: 'opencode-go/deepseek-v4.1-flash#high',
    timeout: 1000,
    cwd: '/tmp/dossier',
    tools: [],
    ...overrides,
  };
}

describe('Pi model names', () => {
  it('turns OpenCode variants into thinking levels', () => {
    expect(normalizePiModel('opencode-go/deepseek-v4.1-flash#high')).toBe(
      'opencode-go/deepseek-v4.1-flash:high',
    );
    expect(normalizePiModel('openrouter/deepseek/flash#low')).toBe(
      'openrouter/deepseek/flash:low',
    );
  });

  it('drops default and unknown variants', () => {
    expect(normalizePiModel('opencode-go/deepseek-v4.1-flash#default')).toBe(
      'opencode-go/deepseek-v4.1-flash',
    );
    expect(normalizePiModel('opencode-go/deepseek-v4.1-flash#weird')).toBe(
      'opencode-go/deepseek-v4.1-flash',
    );
    expect(normalizePiModel('opencode-go/deepseek-v4.1-flash')).toBe(
      'opencode-go/deepseek-v4.1-flash',
    );
    expect(normalizePiModel(null)).toBeNull();
  });
});

describe('Pi command line', () => {
  it('disables every tool for a deny-all agent', () => {
    const args = buildPiArgs(spec(), '/tmp/prompt.md');
    expect(args).toContain('--mode');
    expect(args).toContain('json');
    expect(args).toContain('--no-session');
    expect(args).toContain('--no-skills');
    expect(args).toContain('--no-context-files');
    expect(args).toContain('--no-approve');
    expect(args).toContain('--no-mcp');
    expect(args).toContain('--append-system-prompt');
    expect(args).toContain('/tmp/prompt.md');
    expect(args).toContain('--model');
    expect(args).toContain('opencode-go/deepseek-v4.1-flash:high');
    expect(args).toContain('--no-tools');
    expect(args).not.toContain('--tools');
  });

  it('passes the web tools for a web-only agent', () => {
    const args = buildPiArgs(
      spec({ tools: ['web_fetch', 'web_search'] }),
      '/tmp/prompt.md',
    );
    expect(args).toContain('--tools');
    expect(args).toContain('web_fetch,web_search');
    expect(args).not.toContain('--no-tools');
  });

  it('leaves tools at the harness default when the agent has no policy', () => {
    const args = buildPiArgs(spec({ tools: null }), '/tmp/prompt.md');
    expect(args).not.toContain('--tools');
    expect(args).not.toContain('--no-tools');
  });

  it('omits the model flag when no model is selected', () => {
    const args = buildPiArgs(spec({ model: null }), '/tmp/prompt.md');
    expect(args).not.toContain('--model');
  });
});

describe('Pi JSON output', () => {
  it('reads the final assistant JSON and usage', () => {
    const stdout = [
      JSON.stringify({ type: 'session', id: 'x' }),
      JSON.stringify({
        type: 'message_end',
        message: {
          role: 'assistant',
          content: [{ type: 'text', text: '```json\n{"answer":"yes"}\n```' }],
          stopReason: 'stop',
          usage: {
            input: 10,
            output: 5,
            reasoning: 2,
            cost: { total: 0.01 },
          },
        },
      }),
      JSON.stringify({ type: 'agent_settled', aborted: false }),
    ].join('\n');

    const parsed = parsePiRun(stdout);
    expect(parsed.failure).toBeUndefined();
    expect(parsed.output).toEqual({ answer: 'yes' });
    expect(parsed.stats).toEqual({
      cost: 0.01,
      input: 10,
      output: 5,
      reasoning: 2,
    });
  });

  it('sums usage across assistant turns', () => {
    const message = (input: number) =>
      JSON.stringify({
        type: 'message_end',
        message: {
          role: 'assistant',
          content: [{ type: 'text', text: '{}' }],
          stopReason: 'stop',
          usage: { input, output: 1, cost: { total: input / 100 } },
        },
      });
    const parsed = parsePiRun([message(10), message(20)].join('\n'));
    expect(parsed.stats).toMatchObject({
      input: 30,
      output: 2,
      reasoning: 0,
    });
    expect(parsed.stats?.cost).toBeCloseTo(0.3);
  });

  it('reports model errors even when Pi exits 0', () => {
    const stdout = JSON.stringify({
      type: 'message_end',
      message: {
        role: 'assistant',
        content: [],
        stopReason: 'error',
        errorMessage: 'invalid api key',
      },
    });
    expect(parsePiRun(stdout).failure).toBe('invalid api key');
  });

  it('reports aborted runs', () => {
    const stdout = JSON.stringify({ type: 'agent_settled', aborted: true });
    expect(parsePiRun(stdout).failure).toBe('run aborted');
  });

  it('returns null when the reply has no JSON object', () => {
    const stdout = JSON.stringify({
      type: 'message_end',
      message: {
        role: 'assistant',
        content: [{ type: 'text', text: 'not json' }],
        stopReason: 'stop',
        usage: { input: 1, output: 1 },
      },
    });
    const parsed = parsePiRun(stdout);
    expect(parsed.output).toBeNull();
    expect(parsed.stats).toEqual({
      cost: 0,
      input: 1,
      output: 1,
      reasoning: 0,
    });
  });
});
