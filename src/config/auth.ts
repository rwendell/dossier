import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { configDir } from './paths.js';

export type ApiProvider = 'openrouter' | 'opencode';

const ENV_KEYS: Record<ApiProvider, string> = {
  openrouter: 'OPENROUTER_API_KEY',
  opencode: 'OPENCODE_API_KEY',
};

export function getAuthFile(): string {
  const dir = process.env.DOSSIER_CONFIG_HOME
    ? resolve(process.env.DOSSIER_CONFIG_HOME)
    : configDir;
  return join(dir, 'auth.json');
}

export function loadAuth(): Partial<Record<ApiProvider, string>> {
  const file = getAuthFile();
  if (!existsSync(file)) return {};
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const result: Partial<Record<ApiProvider, string>> = {};
    for (const provider of ['openrouter', 'opencode'] as const) {
      const key = (raw as Record<string, unknown>)[provider];
      if (typeof key === 'string' && key.trim()) result[provider] = key.trim();
    }
    return result;
  } catch {
    return {};
  }
}

export function getApiKey(provider: ApiProvider): string | undefined {
  const env = process.env[ENV_KEYS[provider]]?.trim();
  if (env) return env;
  return loadAuth()[provider];
}

export function hasApiKey(provider: ApiProvider): boolean {
  return Boolean(getApiKey(provider));
}

export function hasAnyApiKey(): boolean {
  return hasApiKey('openrouter') || hasApiKey('opencode');
}

export function saveApiKey(provider: ApiProvider, key: string): void {
  const value = key.trim();
  if (!value) throw new Error('API key is empty.');
  const auth = loadAuth();
  auth[provider] = value;
  mkdirSync(dirname(getAuthFile()), { recursive: true, mode: 0o700 });
  writeFileSync(getAuthFile(), `${JSON.stringify(auth, null, 2)}\n`, {
    mode: 0o600,
  });
  try {
    chmodSync(getAuthFile(), 0o600);
  } catch {
    // Windows does not apply POSIX modes.
  }
}
