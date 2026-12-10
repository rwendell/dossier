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
  });

  it('maps deny-all agents to no tools', () => {
    const auditor = loadAgentSpec('dossier-auditor');
    expect(auditor.tools).toEqual([]);

    const bulletWriter = loadAgentSpec('dossier-bullet-writer');
    expect(bulletWriter.tools).toEqual([]);
  });

  it('treats a prompt without frontmatter as provider defaults', () => {
    const spec = parseAgentMarkdown('custom', 'You are a custom agent.');
    expect(spec.systemPrompt).toBe('You are a custom agent.');
    expect(spec.tools).toBeNull();
  });

  it('refuses permissions the direct backend cannot map', () => {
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
