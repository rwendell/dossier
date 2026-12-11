import { confirm, password, select } from '@inquirer/prompts';
import {
  getAuthFile,
  hasAnyApiKey,
  saveApiKey,
  type ApiProvider,
} from './auth.js';

const NO_KEY_MESSAGE =
  'No model API key configured. Set OPENROUTER_API_KEY (recommended) or OPENCODE_API_KEY, or run `dossier setup`.';

let pendingSetup: Promise<boolean> | null = null;

export function isInteractive(): boolean {
  return Boolean(process.stdin.isTTY && process.stdout.isTTY);
}

/**
 * Called before a model run. Opens the setup wizard when the process has no
 * usable key; non-interactive runs get a clear error instead.
 */
export async function ensureCredentials(): Promise<void> {
  if (hasAnyApiKey()) return;
  if (!isInteractive()) throw new Error(NO_KEY_MESSAGE);

  pendingSetup ??= runSetup({ reason: 'missing' }).finally(() => {
    pendingSetup = null;
  });
  if (!(await pendingSetup)) throw new Error(NO_KEY_MESSAGE);
}

export interface SetupOptions {
  force?: boolean;
  reason?: 'missing' | 'manual';
}

export async function runSetup(options: SetupOptions = {}): Promise<boolean> {
  if (!isInteractive()) {
    throw new Error('`dossier setup` needs an interactive terminal.');
  }
  if (!options.force && hasAnyApiKey()) return true;

  if (options.reason === 'missing') {
    console.log('');
    console.log('Dossier needs a model API key to run.');
  }
  console.log('OpenRouter is recommended: it provides web research and runs every agent.');
  console.log('OpenCode Go is optional and only serves agents that do not use tools.');
  console.log('');

  const choice = await select({
    message: 'Which provider should Dossier use?',
    choices: [
      {
        name: 'OpenRouter (recommended)',
        value: 'openrouter',
      },
      {
        name: 'OpenCode Go (no-tool agents only)',
        value: 'opencode',
      },
      { name: 'Both', value: 'both' },
      { name: 'Skip for now', value: 'skip' },
    ],
  });

  if (choice === 'skip') return false;

  const providers: ApiProvider[] =
    choice === 'both'
      ? ['openrouter', 'opencode']
      : [choice === 'opencode' ? 'opencode' : 'openrouter'];

  for (const provider of providers) {
    const saved = await setupProvider(provider);
    if (!saved) return false;
  }

  if (!providers.includes('openrouter')) {
    console.log('');
    console.log(
      'Note: without OpenRouter, web-research agents (answer, tailor, proposal, scout) cannot run.',
    );
  }
  console.log('');
  console.log(`Keys are stored in ${getAuthFile()} (mode 0600).`);
  console.log('Run `dossier doctor` to verify the setup.');
  return true;
}

async function setupProvider(provider: ApiProvider): Promise<boolean> {
  const label = provider === 'openrouter' ? 'OpenRouter' : 'OpenCode Go';
  for (;;) {
    const key = (
      await password({
        message: `${label} API key`,
        mask: '*',
      })
    ).trim();
    if (!key) {
      const retry = await confirm({
        message: 'No key entered. Try again?',
        default: true,
      });
      if (!retry) return false;
      continue;
    }

    const result = await validateApiKey(provider, key);
    if (result.ok) {
      saveApiKey(provider, key);
      console.log(`Saved ${label} key.`);
      return true;
    }

    console.error(`Invalid key: ${result.detail}`);
    const retry = await confirm({
      message: 'Try another key?',
      default: true,
    });
    if (!retry) return false;
  }
}

export interface KeyValidation {
  ok: boolean;
  detail: string;
}

export async function validateApiKey(
  provider: ApiProvider,
  key: string,
): Promise<KeyValidation> {
  const url =
    provider === 'openrouter'
      ? 'https://openrouter.ai/api/v1/key'
      : 'https://opencode.ai/inference/go/v1/usage';
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key.trim()}`,
  };
  if (provider === 'opencode') {
    headers['User-Agent'] = 'dossier';
    headers['x-opencode-session'] = 'ses_setup';
  }

  try {
    const response = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return { ok: true, detail: 'valid' };
    if (response.status === 401 || response.status === 403) {
      return { ok: false, detail: 'invalid or expired' };
    }
    return { ok: false, detail: `HTTP ${response.status}` };
  } catch (error) {
    return {
      ok: false,
      detail: `could not reach ${provider}: ${(error as Error).message ?? String(error)}`,
    };
  }
}
