import { describe, expect, it } from 'vitest';
import {
  ConfigSchema,
  formatConfig,
  parseConfig,
} from '../src/config/config.js';

const defaults = {
  output: { dir: '', open: true },
  cache: { mode: 'auto' as const, dir: '' },
  theme: 'jsonresume-theme-straightforward',
  provider: 'auto' as const,
  routing: {},
};

describe('machine config defaults', () => {
  it('applies every default to an empty config', () => {
    expect(ConfigSchema.parse({})).toEqual(defaults);
    expect(parseConfig({}, {})).toEqual(defaults);
  });

  it('fills defaults for omitted settings inside a partial config', () => {
    const config = parseConfig(
      {
        output: { open: false },
        cache: { dir: '/tmp/cache' },
      },
      {},
    );
    expect(config).toEqual({
      ...defaults,
      output: { dir: '', open: false },
      cache: { mode: 'auto', dir: '/tmp/cache' },
    });
  });

  it('treats blank settings as omitted', () => {
    const config = parseConfig(
      {
        output: null,
        cache: null,
        theme: null,
        provider: null,
        routing: null,
      },
      {},
    );
    expect(config).toEqual(defaults);
  });

  it('ignores unknown settings such as the old editor field', () => {
    const config = parseConfig({ editor: 'vim', extra: true }, {});
    expect(config).toEqual(defaults);
  });

  it('applies environment overrides after defaults', () => {
    const config = parseConfig(
      {},
      {
        DOSSIER_PROVIDER: 'go',
        DOSSIER_OUTPUT_DIR: '/tmp/out',
      },
    );
    expect(config.provider).toBe('go');
    expect(config.output.dir).toBe('/tmp/out');
  });

  it('parses per-agent routing overrides', () => {
    const config = parseConfig(
      {
        routing: {
          'dossier-auditor': 'go',
          'dossier-tailor': 'openrouter',
        },
      },
      {},
    );
    expect(config.routing).toEqual({
      'dossier-auditor': 'go',
      'dossier-tailor': 'openrouter',
    });
  });

  it('formats the loaded values rather than hardcoding them', () => {
    const config = parseConfig(
      {
        output: { dir: '/tmp/out', open: false },
        cache: { mode: 'release', dir: '/tmp/cache' },
        theme: 'custom-theme',
        provider: 'openrouter',
        routing: {
          'dossier-auditor': 'go',
        },
      },
      {},
    );
    const text = formatConfig(config);
    expect(text).toContain('dir: "/tmp/out"');
    expect(text).toContain('open: false');
    expect(text).toContain('mode: "release"');
    expect(text).toContain('dir: "/tmp/cache"');
    expect(text).toContain('theme: "custom-theme"');
    expect(text).toContain('provider: "openrouter"');
    expect(text).toContain('dossier-auditor: "go"');
    expect(text).not.toContain('editor');
  });
});
