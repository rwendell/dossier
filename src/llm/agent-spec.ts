import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';

export interface AgentSpecMeta {
  agent: string;
  systemPrompt: string;
  /** Tool names used by the direct and Pi backends. Empty means no tools; null means defaults. */
  tools: string[] | null;
  maxTurns?: number;
}

const PI_TOOL_NAMES: Record<string, string> = {
  webfetch: 'web_fetch',
  websearch: 'web_search',
};

export function loadAgentSpec(agent: string): AgentSpecMeta {
  if (!/^[a-z0-9-]+$/.test(agent)) {
    throw new Error(`Invalid agent name "${agent}".`);
  }
  const path = fileURLToPath(
    new URL(`../../agents/${agent}.md`, import.meta.url),
  );
  return parseAgentMarkdown(agent, readFileSync(path, 'utf8'));
}

export function parseAgentMarkdown(
  agent: string,
  markdown: string,
): AgentSpecMeta {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  const raw = match ? parseYaml(match[1]!) : {};
  const systemPrompt = markdown.slice(match?.[0].length ?? 0).trim();
  if (!systemPrompt) {
    throw new Error(`Agent ${agent} has no prompt body.`);
  }

  const frontmatter =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const steps = Number(frontmatter.steps);
  return {
    agent,
    systemPrompt,
    tools: mapPermissions(agent, frontmatter.permissions),
    maxTurns: Number.isFinite(steps) && steps > 0 ? steps : undefined,
  };
}

function mapPermissions(agent: string, value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;

  const rules = value.filter(
    (rule): rule is Record<string, unknown> =>
      Boolean(rule) && typeof rule === 'object' && !Array.isArray(rule),
  );
  const denyAll = rules.some(
    (rule) =>
      rule.action === '*' && rule.resource === '*' && rule.effect === 'deny',
  );
  if (!denyAll) return null;

  const allows = rules.filter((rule) => rule.effect === 'allow');
  if (allows.length === 0) return [];

  const tools: string[] = [];
  for (const rule of allows) {
    if (rule.resource !== '*') {
      throw new Error(
        `Agent ${agent} has an unsupported Pi permission resource.`,
      );
    }
    const tool = PI_TOOL_NAMES[String(rule.action)];
    if (!tool) {
      throw new Error(
        `Agent ${agent} allows "${String(rule.action)}", which the direct and Pi backends cannot map.`,
      );
    }
    if (!tools.includes(tool)) tools.push(tool);
  }
  return tools;
}
