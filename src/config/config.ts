import { existsSync, readFileSync } from 'node:fs';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import { configFile, setConfigCacheSelection } from './paths.js';

export const ProviderSchema = z.enum([
  'auto',
  'opencode',
  'go',
  'openrouter',
]);

export const ConfigSchema = z
  .object({
    output: z
      .object({
        dir: z.string().default(''),
        open: z.boolean().default(true),
      })
      .default({ dir: '', open: true }),
    cache: z
      .object({
        mode: z.enum(['auto', 'dev', 'release']).default('auto'),
        dir: z.string().default(''),
      })
      .default({ mode: 'auto', dir: '' }),
    theme: z.string().default('jsonresume-theme-straightforward'),
    provider: ProviderSchema.default('auto'),
  });

export type Config = z.infer<typeof ConfigSchema>;

export interface LoadedConfig {
  config: Config;
  path: string | null;
}

export function loadConfig(): LoadedConfig {
  if (!existsSync(configFile)) {
    const config = parseConfig({});
    setConfigCacheSelection(config.cache);
    return { config, path: null };
  }

  const raw = parseYaml(readFileSync(configFile, 'utf8')) ?? {};
  const config = parseConfig(raw);
  setConfigCacheSelection(config.cache);
  return { config, path: configFile };
}

/**
 * Parse a raw config object, applying defaults for omitted or blank settings
 * before environment overrides. Exported for tests; loadConfig is the CLI path.
 */
export function parseConfig(
  raw: unknown,
  env: NodeJS.ProcessEnv = process.env,
): Config {
  return withEnv(ConfigSchema.parse(withoutNulls(raw ?? {})), env);
}

function withoutNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutNulls);
  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry == null) continue;
      result[key] = withoutNulls(entry);
    }
    return result;
  }
  return value;
}

function withEnv(
  config: Config,
  env: NodeJS.ProcessEnv = process.env,
): Config {
  return {
    ...config,
    provider: env.DOSSIER_PROVIDER
      ? ProviderSchema.parse(env.DOSSIER_PROVIDER)
      : config.provider,
    output: {
      ...config.output,
      dir: env.DOSSIER_OUTPUT_DIR ?? config.output.dir,
    },
  };
}

export function formatConfig(config: Config): string {
  return `# dossier machine configuration
output:
  # Empty means the current working directory.
  dir: ${JSON.stringify(config.output.dir)}
  # Open the generated PDF when tailoring finishes.
  open: ${config.output.open}

cache:
  # auto | dev | release
  mode: ${JSON.stringify(config.cache.mode)}
  # Optional explicit cache directory; overrides mode.
  dir: ${JSON.stringify(config.cache.dir)}

theme: ${JSON.stringify(config.theme)}
provider: ${JSON.stringify(config.provider)}
`;
}
