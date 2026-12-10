import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getRuntimeDir } from '../src/config/paths.js';
import { runAgent } from '../src/llm/providers.js';

const isWindows = process.platform === 'win32';
const originalPath = process.env.PATH;
const originalCache = process.env.DOSSIER_CACHE_HOME;
const originalHarness = process.env.DOSSIER_HARNESS;
const originalArgsFile = process.env.OPENCODE_ARGS_FILE;

let root = '';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'dossier-opencode-'));
});

afterEach(() => {
  if (originalPath === undefined) delete process.env.PATH;
  else process.env.PATH = originalPath;
  if (originalCache === undefined) delete process.env.DOSSIER_CACHE_HOME;
  else process.env.DOSSIER_CACHE_HOME = originalCache;
  if (originalHarness === undefined) delete process.env.DOSSIER_HARNESS;
  else process.env.DOSSIER_HARNESS = originalHarness;
  if (originalArgsFile === undefined) delete process.env.OPENCODE_ARGS_FILE;
  else process.env.OPENCODE_ARGS_FILE = originalArgsFile;
  rmSync(root, { recursive: true, force: true });
});

describe.skipIf(isWindows)('OpenCode subprocess adapter', () => {
  it('keeps the run/agent/format/model arguments and parses JSONL', async () => {
    const cache = join(root, 'cache');
    const cwd = join(root, 'cwd');
    const argsFile = join(root, 'args.txt');
    mkdirSync(cwd, { recursive: true });
    writeFileSync(
      join(root, 'opencode'),
      `#!/bin/sh
printf '%s\\n' "$@" >> "$OPENCODE_ARGS_FILE"
if [ "$1" = "reload" ]; then exit 0; fi
printf '%s\\n' '{"type":"text","part":{"text":"{\\"ok\\":true}"}}'
printf '%s\\n' '{"type":"step_finish","part":{"cost":0.01,"tokens":{"input":2,"output":1}}}'
`,
      { mode: 0o755 },
    );
    chmodSync(join(root, 'opencode'), 0o755);

    process.env.PATH = `${root}:${originalPath ?? ''}`;
    process.env.DOSSIER_CACHE_HOME = cache;
    delete process.env.DOSSIER_HARNESS;
    process.env.OPENCODE_ARGS_FILE = argsFile;

    const result = await runAgent({
      prompt: 'The task prompt.',
      agent: 'dossier-tailor',
      model: 'opencode/test#high',
      provider: 'opencode',
      harness: 'opencode',
      timeout: 10_000,
      cwd: getRuntimeDir(),
    });

    expect(result.output).toEqual({ ok: true });
    expect(result.stats).toEqual({
      cost: 0.01,
      input: 2,
      output: 1,
      reasoning: 0,
    });
    expect(result.harness).toBe('opencode');

    const args = readFileSync(argsFile, 'utf8');
    expect(args).toContain('run');
    expect(args).toContain('--agent');
    expect(args).toContain('dossier-tailor');
    expect(args).toContain('--format');
    expect(args).toContain('json');
    expect(args).toContain('--model');
    expect(args).toContain('opencode/test#high');
  });
});
