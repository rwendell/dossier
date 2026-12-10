import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import envPaths from 'env-paths';

const defaults = envPaths('dossier', { suffix: '' });

export const packageRoot = fileURLToPath(new URL('../../', import.meta.url));

const isSourceCheckout =
  existsSync(join(packageRoot, '.git')) ||
  existsSync(join(packageRoot, 'src', 'cli', 'index.ts'));

export type CacheMode = 'auto' | 'dev' | 'release';

interface CacheSelection {
  mode?: CacheMode;
  dir?: string;
}

let cliSelection: CacheSelection = {};
let configSelection: CacheSelection = {};

export function setCliCacheSelection(selection: CacheSelection): void {
  cliSelection = { ...selection };
}

export function setConfigCacheSelection(selection: CacheSelection): void {
  configSelection = { ...selection };
}

export function getCacheMode(): 'dev' | 'release' {
  const configured = cliSelection.mode ?? configSelection.mode;
  if (configured === 'dev' || configured === 'release') return configured;

  const envMode = String(process.env.DOSSIER_CACHE_MODE ?? '')
    .trim()
    .toLowerCase();
  if (envMode === 'dev' || envMode === 'release') return envMode;

  if (process.env.DOSSIER_DEV === '1') return 'dev';
  if (process.env.DOSSIER_DEV === '0') return 'release';

  return isSourceCheckout ? 'dev' : 'release';
}

export function getCacheSource(): 'cli' | 'config' | 'env' | 'auto' {
  if (cliSelection.dir || (cliSelection.mode && cliSelection.mode !== 'auto')) {
    return 'cli';
  }
  if (
    configSelection.dir ||
    (configSelection.mode && configSelection.mode !== 'auto')
  ) {
    return 'config';
  }
  if (
    process.env.DOSSIER_CACHE_HOME ||
    process.env.DOSSIER_CACHE_MODE ||
    process.env.DOSSIER_DEV
  ) {
    return 'env';
  }
  return 'auto';
}

export function getCacheDir(): string {
  const explicit =
    cliSelection.dir ||
    configSelection.dir ||
    process.env.DOSSIER_CACHE_HOME;
  if (explicit) return resolve(expandHome(explicit));
  return getCacheMode() === 'dev'
    ? join(packageRoot, '.cache')
    : defaults.cache;
}

export const dataDir = process.env.DOSSIER_DATA_HOME
  ? resolve(process.env.DOSSIER_DATA_HOME)
  : defaults.data;
export const configDir = process.env.DOSSIER_CONFIG_HOME
  ? resolve(process.env.DOSSIER_CONFIG_HOME)
  : defaults.config;

export const careerFile = join(dataDir, 'career.yml');
export const privateCareerFile = join(dataDir, 'career.private.yml');
export const freelanceFile = join(dataDir, 'freelance.yml');
export const legacyProposalFile = join(dataDir, 'proposal.yml');
export const legacyUpworkFile = join(dataDir, 'upwork.yml');
export const configFile = join(configDir, 'config.yml');

export function getRuntimeDir(): string {
  return join(getCacheDir(), 'opencode');
}

export function getAgentsDir(): string {
  return join(getRuntimeDir(), '.opencode', 'agents');
}

export function getPiRuntimeDir(): string {
  return join(getCacheDir(), 'pi');
}

export function getPiAgentPromptFile(agent: string): string {
  const safe = String(agent).replace(/[^a-zA-Z0-9._-]/g, '_');
  return join(getPiRuntimeDir(), `${safe}.md`);
}

export function getLogDir(): string {
  return join(getCacheDir(), 'logs');
}

export function getTraceDir(): string {
  return join(getCacheDir(), 'traces');
}

export function getExamplesDir(): string {
  return join(dataDir, 'examples');
}

export function getPrecursorDir(): string {
  return join(getCacheDir(), 'precursors');
}

/** The JSON Resume that a tailored PDF was rendered from. */
export function precursorPathFor(name: string): string {
  const file = basename(String(name ?? '')).replace(/\.(json|pdf)$/i, '');
  return join(getPrecursorDir(), `${file}.json`);
}

/**
 * Provenance traces are keyed by the resume filename and kept in the cache, so
 * they follow the resume around without landing in the user's directory.
 */
export function tracePathFor(resumePath: string): string {
  const name = basename(resumePath).replace(/\.json$/i, '');
  return join(getTraceDir(), `${name}.trace.json`);
}

export function getProfileCacheDir(): string {
  return join(getCacheDir(), 'freelance');
}

export function getGithubCacheFile(): string {
  return join(getCacheDir(), 'github.json');
}

export function getConfirmedFactsFile(): string {
  return join(getCacheDir(), 'confirmed-facts.json');
}

export function getLocalProjectsCacheFile(): string {
  return join(getCacheDir(), 'local-projects.json');
}

export function ensureBaseDirs(): void {
  for (const dir of [dataDir, configDir, getCacheDir()]) {
    mkdirSync(dir, { recursive: true });
  }
}

export function ensureRuntimeDir(): void {
  mkdirSync(getAgentsDir(), { recursive: true });
}

export function cacheFile(...parts: string[]): string {
  return join(getCacheDir(), ...parts);
}

export function expandHome(value: string): string {
  const text = String(value ?? '').trim();
  if (text === '~') return homedir();
  if (text.startsWith('~/')) return join(homedir(), text.slice(2));
  return text;
}

/**
 * Local projects root. Follows the XDG user-dirs convention: the environment
 * wins, then user-dirs.dirs, then an existing legacy ~/projects, then the XDG
 * default ~/Projects.
 */
export function getProjectsDir(
  env: NodeJS.ProcessEnv = process.env,
  home = homedir(),
): string {
  const explicit = String(env.XDG_PROJECTS_DIR ?? '').trim();
  if (explicit) return expandHome(explicit);

  const configHome =
    String(env.XDG_CONFIG_HOME ?? '').trim() || join(home, '.config');
  try {
    const text = readFileSync(join(configHome, 'user-dirs.dirs'), 'utf8');
    const match = text.match(/^\s*XDG_PROJECTS_DIR\s*=\s*"([^"]*)"/m);
    if (match?.[1]) {
      const value = match[1].replace(/^\$(?:HOME|\{HOME\})(?=\/|$)/, home);
      return expandHome(value);
    }
  } catch {
    // No user-dirs.dirs; fall through to the conventional locations.
  }

  const xdgDefault = join(home, 'Projects');
  const legacy = join(home, 'projects');
  return !existsSync(xdgDefault) && existsSync(legacy) ? legacy : xdgDefault;
}

export function resolveOutputDir(
  configured: string | undefined,
  flag: string | undefined,
  cwd = process.cwd(),
): string {
  const value = flag ?? configured ?? '';
  if (!value.trim()) return cwd;
  const expanded = expandHome(value);
  return isAbsolute(expanded) ? expanded : resolve(cwd, expanded);
}

export function displayPath(path: string, cwd = process.cwd()): string {
  if (path === cwd) return '.';
  if (path.startsWith(`${cwd}/`)) return `.${path.slice(cwd.length)}`;
  return path;
}
