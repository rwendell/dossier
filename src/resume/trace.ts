import type { Career } from '../career/schema.js';
import type { Candidate } from '../evidence/verify.js';
import type { Resume, TailoredDraft, Trace } from './types.js';

/**
 * Catch the common failure where a resume bullet has no trace receipt before
 * running the full verifier.
 */
export function hasTraceCoverage(resume: Resume, trace: Trace): boolean {
  if (!resume || typeof resume !== 'object') return false;
  if (!trace || typeof trace !== 'object') return false;

  const bulletPaths = new Set(
    (Array.isArray(trace.bullets) ? trace.bullets : [])
      .map((entry) => entry?.path)
      .filter(Boolean),
  );
  const projectNames = new Set(
    (Array.isArray(trace.projects) ? trace.projects : [])
      .map((entry) => entry?.name)
      .filter(Boolean),
  );

  for (const [workIndex, work] of (resume.work ?? []).entries()) {
    const highlights = Array.isArray(work.highlights) ? work.highlights : [];
    for (
      let highlightIndex = 0;
      highlightIndex < highlights.length;
      highlightIndex += 1
    ) {
      if (
        !bulletPaths.has(
          `work[${workIndex}].highlights[${highlightIndex}]`,
        )
      ) {
        return false;
      }
    }
  }

  for (const [projectIndex, project] of (resume.projects ?? []).entries()) {
    if (!projectNames.has(project.name ?? '')) return false;
    const highlights = Array.isArray(project.highlights)
      ? project.highlights
      : [];
    for (
      let highlightIndex = 0;
      highlightIndex < highlights.length;
      highlightIndex += 1
    ) {
      if (
        !bulletPaths.has(
          `projects[${projectIndex}].highlights[${highlightIndex}]`,
        )
      ) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Some drafts list project evidence at the project level but omit the
 * per-highlight trace bullets. Fill those in from the project trace when the
 * evidence count makes the mapping unambiguous; otherwise attach the project's
 * evidence list to each missing highlight. Returns true when anything changed.
 */
export function fillProjectBulletTrace(draft: TailoredDraft): boolean {
  let changed = false;
  const bullets = Array.isArray(draft.trace.bullets)
    ? draft.trace.bullets
    : [];
  const paths = new Set(bullets.map((entry) => entry.path));
  const projectTrace = new Map(
    (draft.trace.projects ?? []).map((entry) => [entry.name, entry]),
  );

  for (const [projectIndex, project] of (draft.resume.projects ?? []).entries()) {
    const traceProject = projectTrace.get(project.name ?? '');
    if (!traceProject) continue;
    const evidence = Array.isArray(traceProject.evidence)
      ? traceProject.evidence
      : [];
    const highlights = Array.isArray(project.highlights)
      ? project.highlights
      : [];

    for (
      let highlightIndex = 0;
      highlightIndex < highlights.length;
      highlightIndex += 1
    ) {
      const path = `projects[${projectIndex}].highlights[${highlightIndex}]`;
      if (paths.has(path)) continue;

      const chosen =
        evidence.length === highlights.length
          ? [evidence[highlightIndex]!]
          : evidence;
      if (chosen.length === 0) continue;

      bullets.push({
        path,
        evidence: chosen,
        source: traceProject.source ?? 'career',
      });
      paths.add(path);
      changed = true;
    }
  }

  draft.trace.bullets = bullets;
  return changed;
}

/**
 * The model often cites a project by its display name or id rather than its
 * canonical evidence id. Rewrite those aliases so the trace is stable and the
 * verifier does not reject an otherwise grounded summary.
 */
export function normalizeTraceEvidence(
  draft: TailoredDraft,
  career: Career,
  candidates: Candidate[] = [],
): boolean {
  const aliases = new Map<string, string>();
  for (const project of career.projects) {
    if (!project.name || !project.id) continue;
    const evidence = `project:${project.id}`;
    aliases.set(project.name.toLowerCase(), evidence);
    aliases.set(project.id.toLowerCase(), evidence);
  }
  for (const candidate of candidates) {
    if (!candidate.evidence) continue;
    for (const name of [
      candidate.name,
      candidate.displayName,
      candidate.fullName,
    ]) {
      if (!name) continue;
      const key = String(name).toLowerCase();
      if (!aliases.has(key)) aliases.set(key, candidate.evidence);
    }
  }

  // Confirmed-fact slugs are long, so the model sometimes truncates them or
  // drops a word from the middle.
  const userEvidence = career.confirmed
    .filter((fact) => fact.target !== 'acknowledged')
    .map((fact) => `user:${fact.id}`);
  const matchUserPrefix = (id: string): string | undefined => {
    const lower = id.toLowerCase();
    if (!lower) return undefined;
    const matches = userEvidence.filter((evidence) => {
      const candidate = evidence.toLowerCase();
      return candidate !== lower && candidate.startsWith(lower);
    });
    return matches.length === 1 ? matches[0] : undefined;
  };
  const matchUserTokens = (id: string): string | undefined => {
    const cited = id.toLowerCase().split('-').filter(Boolean);
    if (cited.length < 4) return undefined;
    const matches = userEvidence.filter((evidence) => {
      let index = 0;
      for (const token of evidence.toLowerCase().split('-')) {
        if (token === cited[index]) index += 1;
        if (index === cited.length) return true;
      }
      return false;
    });
    return matches.length === 1 ? matches[0] : undefined;
  };

  let changed = false;
  const replace = (id: string): string => {
    const next =
      aliases.get(String(id).toLowerCase()) ??
      matchUserPrefix(String(id)) ??
      matchUserTokens(String(id)) ??
      id;
    if (next !== id) changed = true;
    return next;
  };

  draft.trace.summary_evidence = (draft.trace.summary_evidence ?? []).map(
    replace,
  );
  for (const bullet of draft.trace.bullets ?? []) {
    bullet.evidence = (bullet.evidence ?? []).map(replace);
  }
  for (const project of draft.trace.projects ?? []) {
    project.evidence = (project.evidence ?? []).map(replace);
  }
  return changed;
}
