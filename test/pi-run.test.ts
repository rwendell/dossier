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
import type { AgentSpec } from '../src/llm/harness.js';
import { runPi } from '../src/llm/pi.js';

const isWindows = process.platform === 'win32';
const originalPath = process.env.PATH;
const originalCache = process.env.DOSSIER_CACHE_HOME;
const originalStdinFile = process.env.PI_STDIN_FILE;

let root = '';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'dossier-pi-'));
});

afterEach(() => {
  if (originalPath === undefined) delete process.env.PATH;
  else process.env.PATH = originalPath;
  if (originalCache === undefined) delete process.env.DOSSIER_CACHE_HOME;
  else process.env.DOSSIER_CACHE_HOME = originalCache;
  if (originalStdinFile === undefined) delete process.env.PI_STDIN_FILE;
  else process.env.PI_STDIN_FILE = originalStdinFile;
  rmSync(root, { recursive: true, force: true });
});

describe.skipIf(isWindows)('Pi subprocess adapter', () => {
  it('passes the prompt on stdin and parses the JSON reply', () => {
    const cache = join(root, 'cache');
    const cwd = join(root, 'cwd');
    const stdinFile = join(root, 'stdin.txt');
    mkdirSync(cwd, { recursive: true });

    const event = JSON.stringify({
      type: 'message_end',
      message: {
        role: 'assistant',
        content: [{ type: 'text', text: '{"answer":"yes"}' }],
        stopReason: 'stop',
        usage: { input: 3, output: 2, cost: { total: 0.001 } },
      },
    });
    writeFileSync(
      join(root, 'pi'),
      `#!/bin/sh\ncat > "$PI_STDIN_FILE"\nprintf '%s\\n' '${event}'\n`,
      { mode: 0o755 },
    );
    chmodSync(join(root, 'pi'), 0o755);

    process.env.PATH = `${root}:${originalPath ?? ''}`;
    process.env.DOSSIER_CACHE_HOME = cache;
    process.env.PI_STDIN_FILE = stdinFile;

    const spec: AgentSpec = {
      agent: 'dossier-auditor',
      prompt: 'The task prompt.',
      systemPrompt: 'You are an auditor.',
      model: 'opencode-go/deepseek-v4.1-flash#high',
      timeout: 10_000,
      cwd,
      tools: [],
    };

    const result = runPi(spec);
    expect(result.status).toBe(0);
    expect(result.failure).toBeUndefined();
    expect(result.output).toEqual({ answer: 'yes' });
    expect(result.stats).toEqual({
      cost: 0.001,
      input: 3,
      output: 2,
      reasoning: 0,
    });
    expect(readFileSync(stdinFile, 'utf8')).toBe(spec.prompt);
    expect(
      readFileSync(join(cache, 'pi', 'dossier-auditor.md'), 'utf8'),
    ).toBe(spec.systemPrompt);
  });
});
