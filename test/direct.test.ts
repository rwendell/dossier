import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentSpec } from '../src/llm/runner.js';
import { parseDirectModel, runDirect } from '../src/llm/direct.js';

const originalOpenRouter = process.env.OPENROUTER_API_KEY;
const originalOpenCode = process.env.OPENCODE_API_KEY;

beforeEach(() => {
  process.env.OPENROUTER_API_KEY = 'test-openrouter-key';
  process.env.OPENCODE_API_KEY = 'test-opencode-key';
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalOpenRouter === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = originalOpenRouter;
  if (originalOpenCode === undefined) delete process.env.OPENCODE_API_KEY;
  else process.env.OPENCODE_API_KEY = originalOpenCode;
});

function spec(overrides: Partial<AgentSpec> = {}): AgentSpec {
  return {
    agent: 'dossier-tailor',
    prompt: 'The task prompt.',
    systemPrompt: 'You are a resume tailoring engine.',
    model: 'openrouter/deepseek/deepseek-v4.1-flash-1017#high',
    timeout: 30_000,
    tools: ['web_fetch', 'web_search'],
    ...overrides,
  };
}

function capture() {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  return { calls };
}

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function requestBody(call: { init: RequestInit }): Record<string, unknown> {
  return JSON.parse(String(call.init.body)) as Record<string, unknown>;
}

describe('direct model parsing', () => {
  it('splits provider, model, and reasoning', () => {
    expect(
      parseDirectModel('openrouter/deepseek/deepseek-v4.1-flash-1017#high'),
    ).toEqual({
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4.1-flash-1017',
      reasoning: 'high',
    });
    expect(parseDirectModel('opencode-go/deepseek-v4.1-flash')).toEqual({
      provider: 'opencode-go',
      model: 'deepseek-v4.1-flash',
      reasoning: undefined,
    });
    expect(parseDirectModel('unknown/model')).toBeNull();
  });
});

describe('OpenRouter direct', () => {
  it('sends server web tools and parses the JSON reply', async () => {
    const seen = capture();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        seen.calls.push({ url, init });
        return reply({
          status: 'completed',
          output: [
            { type: 'reasoning', summary: [] },
            {
              type: 'message',
              content: [
                { type: 'output_text', text: '```json\n{"ok":true}\n```' },
              ],
            },
          ],
          usage: {
            input_tokens: 10,
            output_tokens: 5,
            cost: 0.01,
            output_tokens_details: { reasoning_tokens: 2 },
          },
        });
      }),
    );

    const result = await runDirect(spec());
    expect(result.failure).toBeUndefined();
    expect(result.output).toEqual({ ok: true });
    expect(result.stats).toEqual({
      cost: 0.01,
      input: 10,
      output: 5,
      reasoning: 2,
    });

    expect(seen.calls).toHaveLength(1);
    const call = seen.calls[0]!;
    expect(call.url).toBe('https://openrouter.ai/api/v1/responses');
    expect(call.init.method).toBe('POST');
    expect((call.init.headers as Record<string, string>).Authorization).toBe(
      'Bearer test-openrouter-key',
    );
    const body = requestBody(call);
    expect(body.model).toBe('deepseek/deepseek-v4.1-flash-1017');
    expect(body.input).toBe('The task prompt.');
    expect(body.instructions).toBe('You are a resume tailoring engine.');
    expect(body.reasoning).toEqual({ effort: 'high' });
    expect(body.max_tool_calls).toBe(8);
    expect(body.tools).toEqual([
      expect.objectContaining({ type: 'openrouter:web_search' }),
      expect.objectContaining({ type: 'openrouter:web_fetch' }),
    ]);
  });

  it('omits tools and tool budget for a no-tool agent', async () => {
    const seen = capture();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        seen.calls.push({ url, init });
        return reply({
          status: 'completed',
          output: [
            {
              type: 'message',
              content: [{ type: 'output_text', text: '{"findings":[]}' }],
            },
          ],
          usage: { input_tokens: 3, output_tokens: 2 },
        });
      }),
    );

    await runDirect(
      spec({
        agent: 'dossier-auditor',
        model: 'openrouter/deepseek/deepseek-v4.1-flash-1017',
        tools: [],
      }),
    );
    const body = requestBody(seen.calls[0]!);
    expect(body.tools).toBeUndefined();
    expect(body.max_tool_calls).toBeUndefined();
    expect(body.reasoning).toBeUndefined();
  });

  it('reports HTTP errors without throwing', async () => {
    const fetchMock = vi.fn(async () =>
      reply({ error: { message: 'bad key' } }, 401),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = await runDirect(spec());
    expect(result.failure).toBe('OpenRouter 401: bad key');
    expect(result.output).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries 5xx responses once before succeeding', async () => {
    let calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls += 1;
        if (calls === 1) return reply({ error: { message: 'busy' } }, 503);
        return reply({
          status: 'completed',
          output: [
            {
              type: 'message',
              content: [{ type: 'output_text', text: '{"ok":true}' }],
            },
          ],
          usage: { input_tokens: 1, output_tokens: 1 },
        });
      }),
    );
    const result = await runDirect(spec({ tools: [] }));
    expect(result.output).toEqual({ ok: true });
    expect(calls).toBe(2);
  });

  it('reports a missing key', async () => {
    delete process.env.OPENROUTER_API_KEY;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const result = await runDirect(spec());
    expect(result.failure).toBe('OPENROUTER_API_KEY is not set.');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('OpenCode Go direct', () => {
  it('sends a session id and parses the JSON reply', async () => {
    const seen = capture();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        seen.calls.push({ url, init });
        return reply({
          choices: [
            {
              message: { content: '{"ok":true}' },
              finish_reason: 'stop',
            },
          ],
          usage: {
            prompt_tokens: 10,
            completion_tokens: 5,
            completion_tokens_details: { reasoning_tokens: 1 },
          },
        });
      }),
    );

    const result = await runDirect(
      spec({
        model: 'opencode-go/deepseek-v4.1-flash#high',
        tools: [],
      }),
    );
    expect(result.failure).toBeUndefined();
    expect(result.output).toEqual({ ok: true });
    expect(result.stats).toEqual({
      cost: 0,
      input: 10,
      output: 5,
      reasoning: 1,
    });

    const call = seen.calls[0]!;
    expect(call.url).toBe(
      'https://opencode.ai/inference/go/openai/v1/chat/completions',
    );
    const headers = call.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer test-opencode-key');
    expect(headers['User-Agent']).toBe('dossier');
    expect(headers['x-opencode-session']).toMatch(/^ses_[a-f0-9]+$/);
    const body = requestBody(call);
    expect(body.model).toBe('deepseek-v4.1-flash');
    expect(body.reasoning_effort).toBe('high');
    expect(body.messages).toEqual([
      { role: 'system', content: 'You are a resume tailoring engine.' },
      { role: 'user', content: 'The task prompt.' },
    ]);
  });

  it('refuses web tools on OpenCode Go', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const result = await runDirect(
      spec({ model: 'opencode-go/deepseek-v4.1-flash', tools: ['web_search'] }),
    );
    expect(result.failure).toContain('no web tools');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
