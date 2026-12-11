import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveProviderChain } from '../src/llm/providers.js';

const originals = {
  opencode: process.env.OPENCODE_API_KEY,
  provider: process.env.DOSSIER_LLM_PROVIDER,
  resumeProvider: process.env.RESUME_LLM_PROVIDER,
};

beforeEach(() => {
  delete process.env.OPENCODE_API_KEY;
  delete process.env.DOSSIER_LLM_PROVIDER;
  delete process.env.RESUME_LLM_PROVIDER;
});

afterEach(() => {
  if (originals.opencode === undefined) delete process.env.OPENCODE_API_KEY;
  else process.env.OPENCODE_API_KEY = originals.opencode;
  if (originals.provider === undefined) delete process.env.DOSSIER_LLM_PROVIDER;
  else process.env.DOSSIER_LLM_PROVIDER = originals.provider;
  if (originals.resumeProvider === undefined) {
    delete process.env.RESUME_LLM_PROVIDER;
  } else {
    process.env.RESUME_LLM_PROVIDER = originals.resumeProvider;
  }
});

describe('provider routing', () => {
  it('prefers OpenCode Go for no-tool agents when a key exists', () => {
    process.env.OPENCODE_API_KEY = 'test-key';
    const chain = resolveProviderChain({ tools: [] });
    expect(chain.map((target) => target.name)).toEqual([
      'go',
      'openrouter',
      'openrouter',
    ]);
    expect(chain[0]!.model).toContain('opencode-go/');
  });

  it('keeps web-tool agents on OpenRouter', () => {
    process.env.OPENCODE_API_KEY = 'test-key';
    const chain = resolveProviderChain({
      tools: ['web_fetch', 'web_search'],
    });
    expect(chain.every((target) => target.name === 'openrouter')).toBe(true);
  });

  it('falls back to OpenRouter for no-tool agents without a Go key', () => {
    const chain = resolveProviderChain({ tools: [] });
    expect(chain.every((target) => target.name === 'openrouter')).toBe(true);
  });

  it('uses OpenRouter when the tool policy is unknown', () => {
    process.env.OPENCODE_API_KEY = 'test-key';
    const chain = resolveProviderChain({ tools: null });
    expect(chain.every((target) => target.name === 'openrouter')).toBe(true);
  });

  it('lets an explicit provider override routing', () => {
    process.env.OPENCODE_API_KEY = 'test-key';
    const chain = resolveProviderChain({
      provider: 'openrouter',
      tools: [],
    });
    expect(chain.every((target) => target.name === 'openrouter')).toBe(true);
  });

  it('keeps an explicit Go selection even without a key', () => {
    const chain = resolveProviderChain({ provider: 'go', tools: [] });
    expect(chain).toHaveLength(1);
    expect(chain[0]!.name).toBe('go');
  });

  it('honors a configured provider for an agent', () => {
    process.env.OPENCODE_API_KEY = 'test-key';
    const chain = resolveProviderChain({
      routing: 'openrouter',
      tools: [],
    });
    expect(chain.every((target) => target.name === 'openrouter')).toBe(true);
  });

  it('lets a configured Go provider apply to a web agent', () => {
    const chain = resolveProviderChain({
      routing: 'go',
      tools: ['web_search'],
    });
    expect(chain).toHaveLength(1);
    expect(chain[0]!.name).toBe('go');
  });
});
