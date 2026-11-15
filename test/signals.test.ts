import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { scanProjectSignals } from '../src/projects/signals.js';

describe('project code signals', () => {
  it('detects languages, manifests, dependencies, and capabilities', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dossier-signals-'));
    try {
      mkdirSync(join(dir, 'src'), { recursive: true });
      mkdirSync(join(dir, 'agents'), { recursive: true });
      mkdirSync(join(dir, 'cmd', 'tool'), { recursive: true });
      mkdirSync(join(dir, 'node_modules', 'ignored'), { recursive: true });

      writeFileSync(
        join(dir, 'package.json'),
        JSON.stringify({
          name: 'example-tool',
          private: false,
          bin: { 'example-tool': 'dist/cli.js' },
          scripts: { test: 'vitest run' },
          dependencies: {
            yargs: '^1.0.0',
            puppeteer: '^1.0.0',
            express: '^1.0.0',
            openai: '^1.0.0',
          },
        }),
      );
      writeFileSync(
        join(dir, 'go.mod'),
        'module example.com/tool\n\nrequire github.com/spf13/cobra v1.0.0\n',
      );
      writeFileSync(
        join(dir, 'src', 'agent.ts'),
        "opencode run --agent scout\nimport express from 'express';\nimport puppeteer from 'puppeteer';\n",
      );
      writeFileSync(
        join(dir, 'agents', 'scout.md'),
        'You are an agent with tool calls and function calling.',
      );
      writeFileSync(
        join(dir, 'cmd', 'tool', 'main.go'),
        'package main\nfunc main() {}\n',
      );
      writeFileSync(join(dir, '.env'), 'SECRET=do-not-read');
      writeFileSync(
        join(dir, 'node_modules', 'ignored', 'index.js'),
        'ignored',
      );

      const signals = scanProjectSignals(dir);
      expect(signals.languages.TypeScript).toBe(1);
      expect(signals.languages.Go).toBe(1);
      expect(signals.manifests).toContain('package.json');
      expect(signals.manifests).toContain('go.mod');
      expect(signals.dependencies).toContain('yargs');
      expect(signals.dependencies).toContain('puppeteer');
      expect(signals.dependencies).toContain('express');
      expect(signals.dependencies).toContain('github.com/spf13/cobra');
      expect(signals.bins).toContain('example-tool');
      expect(signals.published).toBe(true);
      expect(signals.signals.aiAgents).toContain('opencode run');
      expect(signals.signals.aiAgents).toContain('agent prompt files');
      expect(signals.signals.llm).toContain('OpenAI');
      expect(signals.signals.api).toContain('Express');
      expect(signals.signals.browserAutomation).toContain('Puppeteer');
      expect(signals.signals.testing).toContain('Vitest');
      expect(signals.signals.cli).toContain('yargs');
      expect(signals.signals.cli).toContain('Cobra');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
