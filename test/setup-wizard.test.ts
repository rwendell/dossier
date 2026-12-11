import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAuthFile } from '../src/config/auth.js';

const selectMock = vi.fn();
const passwordMock = vi.fn();

vi.mock('@inquirer/prompts', () => ({
  select: (...args: unknown[]) => selectMock(...args),
  password: (...args: unknown[]) => passwordMock(...args),
  confirm: vi.fn(),
}));

import { runSetup, ensureCredentials } from '../src/config/setup.js';

const originalConfig = process.env.DOSSIER_CONFIG_HOME;
const originalOpenRouter = process.env.OPENROUTER_API_KEY;
const originalOpenCode = process.env.OPENCODE_API_KEY;
const originalStdin = process.stdin.isTTY;
const originalStdout = process.stdout.isTTY;

let dir = '';

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'dossier-setup-'));
  process.env.DOSSIER_CONFIG_HOME = dir;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.OPENCODE_API_KEY;
  Object.defineProperty(process.stdin, 'isTTY', {
    configurable: true,
    value: true,
  });
  Object.defineProperty(process.stdout, 'isTTY', {
    configurable: true,
    value: true,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  if (originalConfig === undefined) delete process.env.DOSSIER_CONFIG_HOME;
  else process.env.DOSSIER_CONFIG_HOME = originalConfig;
  if (originalOpenRouter === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = originalOpenRouter;
  if (originalOpenCode === undefined) delete process.env.OPENCODE_API_KEY;
  else process.env.OPENCODE_API_KEY = originalOpenCode;
  Object.defineProperty(process.stdin, 'isTTY', {
    configurable: true,
    value: originalStdin,
  });
  Object.defineProperty(process.stdout, 'isTTY', {
    configurable: true,
    value: originalStdout,
  });
  rmSync(dir, { recursive: true, force: true });
});

describe('setup wizard', () => {
  it('validates and stores an OpenRouter key', async () => {
    selectMock.mockResolvedValue('openrouter');
    passwordMock.mockResolvedValue('valid-key');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );

    await expect(runSetup({ force: true })).resolves.toBe(true);
    expect(JSON.parse(readFileSync(getAuthFile(), 'utf8'))).toEqual({
      openrouter: 'valid-key',
    });
  });

  it('returns false when the user skips', async () => {
    selectMock.mockResolvedValue('skip');
    await expect(runSetup({ force: true })).resolves.toBe(false);
    expect(passwordMock).not.toHaveBeenCalled();
  });

  it('fails the run when first-time setup is skipped', async () => {
    selectMock.mockResolvedValue('skip');
    await expect(ensureCredentials()).rejects.toThrow(/No model API key/);
  });

  it('does not prompt when non-interactive', async () => {
    Object.defineProperty(process.stdin, 'isTTY', {
      configurable: true,
      value: false,
    });
    Object.defineProperty(process.stdout, 'isTTY', {
      configurable: true,
      value: false,
    });
    await expect(ensureCredentials()).rejects.toThrow(/No model API key/);
    expect(selectMock).not.toHaveBeenCalled();
  });
});
