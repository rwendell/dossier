import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runAgent } from '../src/llm/providers.js';

const original = {
  config: process.env.DOSSIER_CONFIG_HOME,
  openrouter: process.env.OPENROUTER_API_KEY,
  opencode: process.env.OPENCODE_API_KEY,
};

let dir = '';

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'dossier-config-'));
  process.env.DOSSIER_CONFIG_HOME = dir;
  process.env.OPENROUTER_API_KEY = 'test-openrouter';
  process.env.OPENCODE_API_KEY = 'test-opencode';
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (original.config === undefined) delete process.env.DOSSIER_CONFIG_HOME;
  else process.env.DOSSIER_CONFIG_HOME = original.config;
  if (original.openrouter === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = original.openrouter;
  if (original.opencode === undefined) delete process.env.OPENCODE_API_KEY;
  else process.env.OPENCODE_API_KEY = original.opencode;
  rmSync(dir, { recursive: true, force: true });
});

describe('configured agent routing', () => {
  it('uses the per-agent provider from config.yml', async () => {
    writeFileSync(
      join(dir, 'config.yml'),
      'routing:\n  dossier-auditor: openrouter\n',
    );
    let url = '';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (nextUrl: string) => {
        url = nextUrl;
        return new Response(
          JSON.stringify({
            status: 'completed',
            output: [
              {
                type: 'message',
                content: [{ type: 'output_text', text: '{"findings":[]}' }],
              },
            ],
            usage: { input_tokens: 1, output_tokens: 1 },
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

    expect(result.provider.name).toBe('openrouter');
    expect(url).toContain('openrouter.ai');
    expect(result.output).toEqual({ findings: [] });
  });
});
