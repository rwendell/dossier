import { describe, expect, it } from 'vitest';
import {
  loadAgentSpec,
  parseAgentMarkdown,
} from '../src/llm/agent-spec.js';

describe('agent specs', () => {
  it('maps web-only permissions and strips frontmatter', () => {
    const spec = loadAgentSpec('dossier-tailor');
    expect(spec.systemPrompt).toContain('You are a resume tailoring engine.');
    expect(spec.systemPrompt).not.toContain('permissions:');
    expect(spec.tools).toEqual(['web_fetch', 'web_search']);
    expect(spec.maxTurns).toBe(10);
  });

  it('maps deny-all agents to no tools', () => {
    const auditor = loadAgentSpec('dossier-auditor');
    expect(auditor.tools).toEqual([]);
    expect(auditor.maxTurns).toBe(6);

    const bulletWriter = loadAgentSpec('dossier-bullet-writer');
    expect(bulletWriter.tools).toEqual([]);
    expect(bulletWriter.maxTurns).toBe(4);
  });

  it('treats a prompt without frontmatter as harness defaults', () => {
    const spec = parseAgentMarkdown('custom', 'You are a custom agent.');
    expect(spec.systemPrompt).toBe('You are a custom agent.');
    expect(spec.tools).toBeNull();
    expect(spec.maxTurns).toBeUndefined();
  });

  it('refuses permissions the Pi harness cannot map', () => {
    const markdown = `---
permissions:
  - action: "*"
    resource: "*"
    effect: deny
  - action: bash
    resource: "*"
    effect: allow
---

Body`;
    expect(() => parseAgentMarkdown('custom', markdown)).toThrow(
      /cannot map/,
    );
  });
});
