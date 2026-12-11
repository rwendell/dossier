import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateApiKey } from '../src/config/setup.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('API key validation', () => {
  it('accepts an OpenRouter key on 200', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
    await expect(validateApiKey('openrouter', 'key')).resolves.toEqual({
      ok: true,
      detail: 'valid',
    });
  });

  it('rejects an expired key on 401', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 401 })),
    );
    await expect(validateApiKey('opencode', 'key')).resolves.toEqual({
      ok: false,
      detail: 'invalid or expired',
    });
  });

  it('reports network failures without throwing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );
    const result = await validateApiKey('openrouter', 'key');
    expect(result.ok).toBe(false);
    expect(result.detail).toContain('offline');
  });
});
