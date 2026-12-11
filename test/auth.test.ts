import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  getApiKey,
  getAuthFile,
  loadAuth,
  saveApiKey,
} from '../src/config/auth.js';

const originalConfigHome = process.env.DOSSIER_CONFIG_HOME;
const originalOpenRouter = process.env.OPENROUTER_API_KEY;
const originalOpenCode = process.env.OPENCODE_API_KEY;

let dir = '';

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'dossier-auth-'));
  process.env.DOSSIER_CONFIG_HOME = dir;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.OPENCODE_API_KEY;
});

afterEach(() => {
  if (originalConfigHome === undefined) delete process.env.DOSSIER_CONFIG_HOME;
  else process.env.DOSSIER_CONFIG_HOME = originalConfigHome;
  if (originalOpenRouter === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = originalOpenRouter;
  if (originalOpenCode === undefined) delete process.env.OPENCODE_API_KEY;
  else process.env.OPENCODE_API_KEY = originalOpenCode;
  rmSync(dir, { recursive: true, force: true });
});

describe('stored API keys', () => {
  it('saves and loads a key', () => {
    saveApiKey('openrouter', 'test-key');
    expect(loadAuth()).toEqual({ openrouter: 'test-key' });
    expect(getApiKey('openrouter')).toBe('test-key');
    expect(JSON.parse(readFileSync(getAuthFile(), 'utf8'))).toEqual({
      openrouter: 'test-key',
    });
    if (process.platform !== 'win32') {
      expect(statSync(getAuthFile()).mode & 0o777).toBe(0o600);
    }
  });

  it('prefers environment keys over stored keys', () => {
    saveApiKey('openrouter', 'stored');
    process.env.OPENROUTER_API_KEY = 'from-env';
    expect(getApiKey('openrouter')).toBe('from-env');
  });

  it('ignores a malformed auth file', () => {
    saveApiKey('opencode', 'stored');
    expect(getApiKey('opencode')).toBe('stored');
    // Invalid JSON is treated as no stored credential.
    writeFileSync(getAuthFile(), '{not json', 'utf8');
    expect(loadAuth()).toEqual({});
    expect(getApiKey('opencode')).toBeUndefined();
  });
});
