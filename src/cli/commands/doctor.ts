import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import type { CommandModule } from 'yargs';
import { loadCareer } from '../../career/load.js';
import { loadConfig, type Config } from '../../config/config.js';
import {
  careerFile,
  configFile,
  dataDir,
  getCacheDir,
  getCacheMode,
  getCacheSource,
  getConfirmedFactsFile,
  getExamplesDir,
  getGithubCacheFile,
  getLocalProjectsCacheFile,
  privateCareerFile,
  freelanceFile,
} from '../../config/paths.js';
import {
  isNoteClaim,
  loadConfirmedFacts,
} from '../../evidence/confirmed.js';
import {
  fallbackFontsInstalled,
  getFontDir,
  isSymbolFont,
  systemSerif,
} from '../../resume/fonts.js';
import { loadFreelanceConfig } from '../../upwork/settings.js';
import { getApiKey, hasAnyApiKey } from '../../config/auth.js';
import { isInteractive, runSetup } from '../../config/setup.js';
import { styles } from '../../util/style.js';

type Status = 'ok' | 'warn' | 'error' | 'info';

export const doctorCommand: CommandModule = {
  command: 'doctor',
  describe: 'Check the local dossier setup and external tools',
  handler: async () => {
    let config: Config | null = null;
    let configError = '';
    try {
      config = loadConfig().config;
    } catch (error) {
      configError = oneLine(error);
    }

    if (!hasAnyApiKey() && isInteractive()) {
      try {
        await runSetup({ reason: 'missing' });
      } catch {
        // Keep running diagnostics even if the user cancels setup.
      }
    }

    const cacheDir = getCacheDir();
    const githubCacheFile = getGithubCacheFile();
    const localProjectsCacheFile = getLocalProjectsCacheFile();
    let failures = 0;
    let warnings = 0;

    const paint = (status: Status, value: string) => {
      if (status === 'ok') return styles.ok(value);
      if (status === 'warn') return styles.warn(value);
      if (status === 'error') return styles.error(value);
      return styles.info(value);
    };

    const line = (status: Status, label: string, detail: string) => {
      const keyword = paint(status, `[${status}]`.padEnd(7));
      console.log(`  ${keyword}  ${label.padEnd(20)} ${detail}`);
    };

    const check = (
      label: string,
      ok: boolean,
      detail: string,
      required = false,
    ) => {
      const status: Status = ok ? 'ok' : required ? 'error' : 'warn';
      if (status === 'error') failures += 1;
      if (status === 'warn') warnings += 1;
      line(status, label, detail);
    };

    const info = (label: string, detail: string) => {
      line('info', label, detail);
    };

    const heading = (title: string) => {
      console.log('');
      console.log(styles.heading(title));
    };

    console.log(styles.heading('dossier doctor'));
    console.log(styles.muted('Local setup and external tool checks'));

    heading('Environment');
    const nodeMajor = Number(process.versions.node.split('.')[0]);
    check('node', nodeMajor >= 20, process.versions.node, true);

    const openRouterKey = getApiKey('openrouter');
    const openCodeKey = getApiKey('opencode');
    check(
      'api keys',
      Boolean(openRouterKey || openCodeKey),
      openRouterKey || openCodeKey
        ? [openRouterKey && 'OpenRouter', openCodeKey && 'OpenCode Go']
            .filter(Boolean)
            .join(' + ')
        : 'set OPENROUTER_API_KEY and/or OPENCODE_API_KEY',
      true,
    );
    if (openRouterKey) {
      const result = await probeOpenRouterKey(openRouterKey);
      check(
        'openrouter key',
        result.status === 'ok',
        result.detail,
        result.status === 'error',
      );
    } else {
      check(
        'openrouter key',
        false,
        'missing; web research needs it',
        false,
      );
    }
    if (openCodeKey) {
      const result = await probeOpenCodeKey(openCodeKey);
      check('opencode key', result.status === 'ok', result.detail, false);
    } else {
      info('opencode key', 'optional; no-tool agents');
    }

    const ghVersion = commandVersion('gh', ['--version']);
    check('gh', Boolean(ghVersion), ghVersion || 'not found', false);

    try {
      const puppeteer = (await import('puppeteer')).default;
      const path = puppeteer.executablePath();
      check('chrome', existsSync(path), styles.path(path), false);
    } catch (error) {
      check('chrome', false, oneLine(error), false);
    }

    if (process.platform === 'linux') {
      const serif = systemSerif();
      const usable = serif ? !isSymbolFont(serif) : false;
      const installed = fallbackFontsInstalled();
      check(
        'pdf fonts',
        usable || installed,
        usable
          ? `${serif} (system)`
          : installed
            ? `fallback font (${styles.path(getFontDir())})`
            : `${serif ?? 'no serif'} resolves to a symbol font; run \`dossier fonts --install\``,
        false,
      );
    }

    heading('Data');
    check('data dir', existsSync(dataDir), styles.path(dataDir), true);

    const haveCareer = existsSync(careerFile);
    check(
      'career.yml',
      haveCareer,
      haveCareer ? styles.path(careerFile) : 'missing; run `dossier init`',
      true,
    );

    if (haveCareer) {
      try {
        const { career } = loadCareer();
        check(
          'career data',
          true,
          `valid · ${plural(career.roles.length, 'role')} · ${plural(
            career.projects.length,
            'project',
          )} · ${plural(career.skillGroups.length, 'skill group')}`,
          true,
        );
      } catch (error) {
        check('career data', false, oneLine(error), true);
      }
    } else {
      info('career data', 'skipped');
    }

    if (existsSync(privateCareerFile)) {
      check(
        'career.private',
        true,
        `present · ${styles.path(privateCareerFile)}`,
        false,
      );
    } else {
      info('career.private', 'optional; not set');
    }

    if (configError) {
      check('config.yml', false, configError, true);
    } else if (existsSync(configFile)) {
      check(
        'config.yml',
        true,
        `valid · ${styles.path(configFile)}`,
        false,
      );
    } else {
      info('config.yml', 'using built-in defaults');
    }

    let freelancePath: string | null = null;
    let freelanceError = '';
    try {
      freelancePath = loadFreelanceConfig().path;
    } catch (error) {
      freelanceError = oneLine(error);
    }
    if (freelanceError) {
      check('freelance.yml', false, freelanceError, true);
    } else if (freelancePath) {
      check(
        'freelance.yml',
        true,
        `valid · ${styles.path(freelancePath)}`,
        false,
      );
    } else {
      info('freelance.yml', 'using built-in defaults');
    }

    heading('Cache');
    if (existsSync(cacheDir)) {
      check('cache dir', true, styles.path(cacheDir), false);
    } else {
      info('cache dir', `${styles.path(cacheDir)} (created on demand)`);
    }

    const projectCache =
      existsSync(githubCacheFile) || existsSync(localProjectsCacheFile);
    check(
      'project cache',
      projectCache,
      projectCache
        ? 'synced'
        : 'run `dossier sync github` or `dossier sync local`',
      false,
    );

    heading('Runtime');
    if (existsSync(getExamplesDir())) {
      check('examples', true, styles.path(getExamplesDir()), false);
    } else {
      info('examples', 'run `dossier init`');
    }

    heading('Info');
    info('provider', config?.provider ?? 'unknown (config error)');
    info('cache mode', `${getCacheMode()} (${getCacheSource()})`);
    info('freelance config', freelancePath ?? 'using built-in defaults');
    const confirmedFacts = loadConfirmedFacts();
    info(
      'confirmed facts',
      confirmedFacts.length > 0
        ? `${confirmedFacts.length} saved · ${styles.path(getConfirmedFactsFile())}`
        : 'none',
    );
    const instructionClaims = confirmedFacts.filter(
      (fact) => fact.target !== 'acknowledged' && isNoteClaim(fact.text),
    );
    if (instructionClaims.length > 0) {
      check(
        'fact claims',
        false,
        `${instructionClaims.length} read like notes, not claims; skipped at load`,
        false,
      );
    }

    console.log('');
    if (failures > 0 || warnings > 0) {
      const summary: string[] = [];
      if (failures > 0) {
        summary.push(
          `${styles.error('[error]')} ${failures} error${failures === 1 ? '' : 's'}`,
        );
      }
      if (warnings > 0) {
        summary.push(
          `${styles.warn('[warn]')} ${warnings} warning${warnings === 1 ? '' : 's'}`,
        );
      }
      console.log(summary.join('  '));
    } else {
      console.log(`${styles.ok('[ok]')} all checks passed`);
    }

    if (failures > 0) {
      process.exitCode = 1;
    }
  },
};

interface KeyProbe {
  status: 'ok' | 'warn' | 'error';
  detail: string;
}

function probeOpenRouterKey(key: string): Promise<KeyProbe> {
  return probeKey('https://openrouter.ai/api/v1/key', key, {}, 'OpenRouter');
}

function probeOpenCodeKey(key: string): Promise<KeyProbe> {
  return probeKey(
    'https://opencode.ai/inference/go/v1/usage',
    key,
    {
      'User-Agent': 'dossier',
      'x-opencode-session': 'ses_doctor',
    },
    'OpenCode',
  );
}

async function probeKey(
  url: string,
  key: string,
  headers: Record<string, string>,
  label: string,
): Promise<KeyProbe> {
  try {
    const response = await fetch(url, {
      headers: { ...headers, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(5_000),
    });
    if (response.ok) return { status: 'ok', detail: 'valid' };
    if (response.status === 401 || response.status === 403) {
      return { status: 'error', detail: 'invalid or expired' };
    }
    return { status: 'warn', detail: `HTTP ${response.status}` };
  } catch (error) {
    return {
      status: 'warn',
      detail: `${label} check failed: ${oneLine(error)}`,
    };
  }
}

function commandVersion(command: string, args: string[]): string {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    timeout: 10_000,
  });
  if (result.error || result.status !== 0) return '';
  return firstLine(result.stdout);
}

function firstLine(value: unknown): string {
  return String(value ?? '')
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean) ?? '';
}

function oneLine(value: unknown, length = 120): string {
  const text = firstLine(value);
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

function plural(count: number, singular: string): string {
  return `${count} ${singular}${count === 1 ? '' : 's'}`;
}
