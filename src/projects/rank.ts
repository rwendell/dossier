import type { Career } from '../career/schema.js';
import type { Job } from '../job/types.js';
import type {
  GitHubData,
  LocalProjectsData,
  ProjectCandidate,
} from './types.js';
import type { ProjectSignals } from './signals.js';

export interface ScoredProject {
  repo: GitHubData['repos'][number] | LocalProjectsData['projects'][number];
  matched: string[];
  /** Matches against name, description, topics, languages, and commits. */
  matchedStrong: string[];
  /** Matches only found in README text, which is noisier. */
  matchedWeak: string[];
  baseScore: number;
  pinned: boolean;
  /** Zero-based position in `career.preferredProjects`, or null. */
  preferenceIndex: number | null;
  score: number;
}

export interface RankProjectsResult {
  tokens: string[];
  scored: ScoredProject[];
  selected: ProjectCandidate[];
}

type VisibleRepo =
  | (GitHubData['repos'][number] & { source: string; evidence: string })
  | (LocalProjectsData['projects'][number] & {
      source: 'local';
      evidence: string;
      pushedAt?: string;
    });

function visibleRepos(
  github: GitHubData | null,
  local: LocalProjectsData | null,
  career: Career,
): VisibleRepo[] {
  const localSignals = new Map<string, ProjectSignals>();
  for (const project of local?.projects ?? []) {
    if (!project.signals) continue;
    for (const key of [
      project.remoteFullName,
      project.name,
      project.displayName,
    ]) {
      if (key) localSignals.set(String(key).toLowerCase(), project.signals);
    }
  }

  const repos: VisibleRepo[] = [
    ...(github?.repos ?? []).map((repo) => ({
      ...repo,
      source: repo.source || 'github',
      evidence:
        repo.evidence ||
        (repo.source === 'org' && repo.fullName
          ? `github:${repo.fullName}`
          : `github:${repo.name}`),
      signals:
        repo.signals ??
        localSignals.get(
          String(repo.fullName || repo.name).toLowerCase(),
        ),
    })),
    ...(local?.projects ?? []).map((project) => ({
      ...project,
      source: 'local' as const,
      evidence: project.evidence || `local:${project.name}`,
      pushedAt: project.lastCommit,
    })),
  ].filter((repo) => repo.included !== false);

  const curatedRepos = new Set(
    career.projects
      .map((project) => project.repo)
      .filter(Boolean)
      .map((repo) => String(repo).split('/').pop()!.toLowerCase()),
  );

  return repos.filter(
    (repo) =>
      repo.source === 'local' || !curatedRepos.has(repo.name.toLowerCase()),
  );
}

/**
 * Every cached project, without ranking against a job. Used to validate
 * evidence ids when verifying a resume after the fact.
 */
export function allProjectCandidates(
  github: GitHubData | null,
  local: LocalProjectsData | null,
  career: Career,
): ProjectCandidate[] {
  return visibleRepos(github, local, career).map((repo) => toCandidate(repo));
}

export function rankProjects(
  github: GitHubData | null,
  local: LocalProjectsData | null,
  career: Career,
  job: Job,
  limit = 12,
): RankProjectsResult {
  const repos = visibleRepos(github, local, career);
  const preferences = buildPreferenceMap(career.preferredProjects ?? []);

  const tokens = keywords(job.body || job.title);
  if (repos.length === 0) {
    return { tokens, scored: [], selected: [] };
  }

  const scored: ScoredProject[] = repos
    .map((repo) => {
      const strongHaystack = [
        repo.name,
        'displayName' in repo ? repo.displayName : '',
        repo.description,
        ...(repo.topics ?? []),
        ...(repo.languages ?? []),
        ...('localCommits' in repo ? (repo.localCommits ?? []) : []),
      ]
        .join(' ')
        .toLowerCase();
      const readmeHaystack = String(repo.readme ?? '').toLowerCase();
      const matchedStrong = tokens.filter((token) =>
        matchesToken(strongHaystack, token),
      );
      const matchedWeak = tokens.filter(
        (token) =>
          !matchedStrong.includes(token) &&
          matchesToken(readmeHaystack, token),
      );
      return {
        repo,
        matched: [...matchedStrong, ...matchedWeak],
        matchedStrong,
        matchedWeak,
        baseScore: matchedStrong.length,
        pinned: Boolean(repo.pinned),
        preferenceIndex: matchPreference(repo, preferences),
        score: matchedStrong.length * 5 + Math.min(matchedWeak.length, 5),
      };
    })
    .sort(
      (a, b) =>
        Number(b.baseScore > 0) - Number(a.baseScore > 0) ||
        comparePreference(a.preferenceIndex, b.preferenceIndex) ||
        b.score - a.score ||
        Number(b.pinned) - Number(a.pinned) ||
        String(b.repo.pushedAt).localeCompare(String(a.repo.pushedAt)),
    );

  return {
    tokens,
    scored,
    selected: scored
      // README-only matches are usually incidental prose, not project
      // evidence, so require at least one structural match.
      .filter((entry) => entry.baseScore > 0)
      .slice(0, limit)
      .map(({ repo }) => toCandidate(repo)),
  };
}

export function selectProjects(
  github: GitHubData | null,
  local: LocalProjectsData | null,
  career: Career,
  job: Job,
  limit = 12,
): ProjectCandidate[] {
  return rankProjects(github, local, career, job, limit).selected;
}

function toCandidate(
  repo: GitHubData['repos'][number] | LocalProjectsData['projects'][number],
): ProjectCandidate {
  const local = repo as LocalProjectsData['projects'][number];
  const github = repo as GitHubData['repos'][number];
  return {
    name: repo.name,
    displayName: local.displayName || repo.name,
    source: repo.source || 'github',
    evidence: repo.evidence || `github:${repo.name}`,
    url: repo.url || local.remote || '',
    homepage: github.homepage || '',
    description: repo.description || '',
    topics: repo.topics ?? [],
    languages: repo.languages ?? [],
    pinned: Boolean(github.pinned),
    included: true,
    localPath: local.path || undefined,
    localCommits: local.localCommits ?? [],
    remoteFullName: local.remoteFullName || undefined,
    readme: String(repo.readme ?? '').slice(0, 2500),
    signals: repo.signals,
  };
}

function buildPreferenceMap(values: string[]): Map<string, number> {
  const map = new Map<string, number>();
  values.forEach((value, index) => {
    const raw = String(value ?? '').trim();
    if (!raw) return;
    const key = canonicalProjectKey(raw);
    if (!key) return;
    if (!map.has(key)) map.set(key, index);
  });
  return map;
}

function matchPreference(
  repo: VisibleRepo,
  preferences: Map<string, number>,
): number | null {
  let best: number | null = null;
  for (const key of projectKeys(repo)) {
    const index = preferences.get(key);
    if (index != null && (best == null || index < best)) best = index;
  }
  return best;
}

function projectKeys(repo: VisibleRepo): string[] {
  const values: unknown[] = [repo.name, repo.evidence];
  if ('displayName' in repo) values.push(repo.displayName);
  if ('fullName' in repo) values.push(repo.fullName);
  if ('remoteFullName' in repo) values.push(repo.remoteFullName);
  if ('url' in repo) values.push(repo.url);

  const keys = new Set<string>();
  for (const value of values) {
    const key = canonicalProjectKey(value);
    if (!key) continue;
    keys.add(key);
    const short = key.split('/').pop();
    if (short) keys.add(short);
  }
  return [...keys];
}

function canonicalProjectKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/[^/]+\//, '')
    .replace(/\.git$/, '')
    .replace(/^\/+|\/+$/g, '');
}

function comparePreference(
  a: number | null,
  b: number | null,
): number {
  if (a === b) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return a - b;
}

const STOPWORDS = new Set(
  `about above after again against all also and any are because been before being below between both but can could did does doing down during each few for from further had has have having here how into its itself just more most only other our out over own same should some such than that the their them then there these they this those through too under until very was were what when where which while who whom why will with would you your no nor not
  able across add added already also always another apply application applications around available back based become becomes best better big build building built call calls case cases change changes come comes company companies complete could create current currently day days different does done during each easy end enough even every example experience experienced feel find first fit following form found full get gets give gives going good great group groups help high hire hiring idea important include includes including instead job jobs keep kind know last later least less let like likely long look looking lot low make makes many may maybe mean means might more most much must need needed needs new next note notes now off often old once one ones only open order other others over part per place plan please position positions possible post posted project projects provide provides put quick really right role roles run running same say see seem seems set several should show side since small some someone something start started still strong sure take taken task tasks team teams tell than that thing things think time times today together took try two under until use used useful uses using usually view want wants way ways week weeks well whole will work worked working works year years code etc eg top user users usage multiple non specific rather third side thing things`
    .split(/\s+/)
    .filter(Boolean),
);

function keywords(text: string): string[] {
  const words = text
    .toLowerCase()
    .split(/[^a-z0-9+#.]+/)
    // Keep "." inside tokens for node.js and friends, but drop sentence
    // punctuation that survived the split, e.g. "businesses.".
    .map((word) => word.replace(/^\.+|\.+$/g, ''))
    .filter(
      (word) =>
        (word.length > 2 || SHORT_KEYWORDS.has(word)) &&
        !STOPWORDS.has(word) &&
        !/^\d+$/.test(word) &&
        /[a-z]/.test(word),
    );
  return [...new Set(words)];
}

function matchesToken(haystack: string, token: string): boolean {
  if (token.length > 2) return haystack.includes(token);
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(
    haystack,
  );
}

const SHORT_KEYWORDS = new Set([
  'go',
  'ai',
  'ml',
  'db',
  'os',
  'ui',
  'ux',
  'qa',
  'ci',
  'cd',
  'vm',
  '2d',
  '3d',
]);
