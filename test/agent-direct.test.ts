import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runAgent } from '../src/llm/providers.js';

const originalKey = process.env.OPENROUTER_API_KEY;
const originalHarness = process.env.DOSSIER_HARNESS;

beforeEach(() => {
  process.env.OPENROUTER_API_KEY = 'test-openrouter-key';
  delete process.env.DOSSIER_HARNESS;
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalKey === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = originalKey;
  if (originalHarness === undefined) delete process.env.DOSSIER_HARNESS;
  else process.env.DOSSIER_HARNESS = originalHarness;
});

describe('default direct backend', () => {
  it('runs the shipped agent through OpenRouter without a harness', async () => {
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
      cwd: '/tmp/dossier',
    });

    expect(result.harness).toBe('direct');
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
});
