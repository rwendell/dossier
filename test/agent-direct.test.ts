import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runAgent } from '../src/llm/providers.js';

const originalKey = process.env.OPENROUTER_API_KEY;
const originalGoKey = process.env.OPENCODE_API_KEY;

beforeEach(() => {
  process.env.OPENROUTER_API_KEY = 'test-openrouter-key';
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalKey === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = originalKey;
  if (originalGoKey === undefined) delete process.env.OPENCODE_API_KEY;
  else process.env.OPENCODE_API_KEY = originalGoKey;
});

describe('default direct backend', () => {
  it('runs the shipped agent through OpenRouter', async () => {
    let body: Record<string, unknown> | null = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        body = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            status: 'completed',
            output: [
              {
                type: 'message',
                content: [
                  {
                    type: 'output_text',
                    text: '{"resume":{},"trace":{}}',
                  },
                ],
              },
            ],
            usage: { input_tokens: 10, output_tokens: 5, cost: 0.01 },
          }),
          { status: 200 },
        );
      }),
    );

    const result = await runAgent({
      prompt: 'Tailor this resume.',
      agent: 'dossier-tailor',
      model: 'openrouter/deepseek/deepseek-v4.1-flash-1017#high',
      provider: 'openrouter',
      timeout: 30_000,
    });

    expect(result.output).toEqual({ resume: {}, trace: {} });
    expect(body).not.toBeNull();
    expect(body!.instructions).toContain(
      'You are a resume tailoring engine.',
    );
    expect(body!.tools).toEqual([
      expect.objectContaining({ type: 'openrouter:web_search' }),
      expect.objectContaining({ type: 'openrouter:web_fetch' }),
    ]);
  });

  it('routes a no-tool agent to OpenCode Go', async () => {
    process.env.OPENCODE_API_KEY = 'test-go-key';
    let url = '';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (nextUrl: string) => {
        url = nextUrl;
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: { content: '{"findings":[]}' },
                finish_reason: 'stop',
              },
            ],
            usage: { prompt_tokens: 5, completion_tokens: 2 },
          }),
          { status: 200 },
        );
      }),
    );

    const result = await runAgent({
      prompt: 'Audit this draft.',
      agent: 'dossier-auditor',
      timeout: 30_000,
    });

    expect(result.provider.name).toBe('go');
    expect(url).toBe(
      'https://opencode.ai/inference/go/openai/v1/chat/completions',
    );
    expect(result.output).toEqual({ findings: [] });
  });
});
