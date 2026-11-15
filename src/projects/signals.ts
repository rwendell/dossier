import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

export interface ProjectSignals {
  fileCount: number;
  languages: Record<string, number>;
  manifests: string[];
  dependencies: string[];
  scripts: string[];
  bins: string[];
  published: boolean;
  signals: {
    aiAgents: string[];
    llm: string[];
    api: string[];
    browserAutomation: string[];
    testing: string[];
    data: string[];
    cli: string[];
  };
}

const MAX_FILES = 3000;
const MAX_READS = 150;
const MAX_DEPTH = 5;
const MAX_BYTES = 200_000;

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'target',
  '.cache',
  'vendor',
  '.venv',
  'venv',
  '__pycache__',
  'coverage',
  '.next',
  '.nuxt',
  '.turbo',
  'Pods',
  'DerivedData',
  '.gradle',
  'out',
]);

const MANIFESTS = new Set([
  'package.json',
  'go.mod',
  'requirements.txt',
  'pyproject.toml',
  'cargo.toml',
  'pom.xml',
  'build.gradle',
  'build.gradle.kts',
  'composer.json',
  'gemfile',
]);

const SOURCE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.go',
  '.py',
  '.rs',
  '.java',
  '.kt',
  '.kts',
  '.cs',
  '.rb',
  '.php',
  '.sh',
  '.bash',
  '.yml',
  '.yaml',
  '.toml',
]);

const LANGUAGE_BY_EXT: Record<string, string> = {
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.js': 'JavaScript',
  '.jsx': 'JavaScript',
  '.mjs': 'JavaScript',
  '.cjs': 'JavaScript',
  '.go': 'Go',
  '.py': 'Python',
  '.rs': 'Rust',
  '.java': 'Java',
  '.kt': 'Kotlin',
  '.kts': 'Kotlin',
  '.cs': 'C#',
  '.rb': 'Ruby',
  '.php': 'PHP',
  '.sh': 'Shell',
  '.bash': 'Shell',
  '.sql': 'SQL',
};

const SIGNAL_PATTERNS: Array<
  [keyof ProjectSignals['signals'], string, RegExp]
> = [
  ['aiAgents', 'opencode run', /\bopencode\s+run\b/i],
  ['aiAgents', 'agent flags', /--agent\b/i],
  ['aiAgents', 'agent prompt files', /\bagents?\/[^\s]*\.(?:md|txt)\b/i],
  ['aiAgents', 'tool calls', /\btool[_ ]?calls?\b/i],
  ['aiAgents', 'function calling', /\bfunction calling\b/i],
  ['aiAgents', 'MCP', /\bmodel context protocol\b|\bmcp\b/i],
  ['aiAgents', 'LangChain', /\blangchain\b/i],
  ['aiAgents', 'LlamaIndex', /\bllamaindex\b/i],
  ['aiAgents', 'CrewAI', /\bcrewai\b/i],
  ['aiAgents', 'AutoGen', /\bautogen\b/i],
  ['llm', 'OpenAI', /\bopenai\b/i],
  ['llm', 'Anthropic', /\banthropic\b/i],
  ['llm', 'OpenRouter', /\bopenrouter\b/i],
  ['llm', 'Ollama', /\bollama\b/i],
  ['llm', 'Gemini', /\bgemini\b/i],
  ['llm', 'LLM', /\bllms?\b/i],
  ['llm', 'chat completion', /\bchat completions?\b/i],
  ['llm', 'embeddings', /\bembeddings?\b/i],
  ['api', 'Express', /\bexpress\b/i],
  ['api', 'Fastify', /\bfastify\b/i],
  ['api', 'NestJS', /\bnestjs\b/i],
  ['api', 'FastAPI', /\bfastapi\b/i],
  ['api', 'Flask', /\bflask\b/i],
  ['api', 'Django', /\bdjango\b/i],
  ['api', 'Spring', /\bspringframework\b|\bspring boot\b/i],
  ['api', 'OpenAPI', /\bopenapi\b|\bswagger\b/i],
  ['api', 'GraphQL', /\bgraphql\b/i],
  ['api', 'tRPC', /\btrpc\b/i],
  ['api', 'gRPC', /\bgrpc\b/i],
  ['api', 'REST API', /\brest(?:ful)? api\b/i],
  ['api', 'routes/controllers', /\b(?:routes?|controllers?|handlers?)\b/i],
  ['browserAutomation', 'Puppeteer', /\bpuppeteer\b/i],
  ['browserAutomation', 'Playwright', /\bplaywright\b/i],
  ['browserAutomation', 'Selenium', /\bselenium\b/i],
  ['browserAutomation', 'Chrome DevTools', /\bchrome devtools\b/i],
  ['browserAutomation', 'CDP', /\bcdp\b/i],
  ['browserAutomation', 'WebDriver', /\bwebdriver\b/i],
  ['testing', 'Vitest', /\bvitest\b/i],
  ['testing', 'Jest', /\bjest\b/i],
  ['testing', 'Mocha', /\bmocha\b/i],
  ['testing', 'Cypress', /\bcypress\b/i],
  ['testing', 'Playwright Test', /\bplaywright\/test\b/i],
  ['testing', 'pytest', /\bpytest\b/i],
  ['testing', 'JUnit', /\bjunit\b/i],
  ['testing', 'RSpec', /\brspec\b/i],
  ['testing', 'go test', /\bgo test\b/i],
  ['data', 'Kafka', /\bkafka\b/i],
  ['data', 'PostgreSQL', /\bpostgres(?:ql)?\b/i],
  ['data', 'MySQL', /\bmysql\b/i],
  ['data', 'SQLite', /\bsqlite\b/i],
  ['data', 'Snowflake', /\bsnowflake\b/i],
  ['data', 'BigQuery', /\bbigquery\b/i],
  ['data', 'Spark', /\bspark\b/i],
  ['data', 'Flink', /\bflink\b/i],
  ['data', 'Airflow', /\bairflow\b/i],
  ['data', 'dbt', /\bdbt\b/i],
  ['data', 'Redis', /\bredis\b/i],
  ['data', 'MongoDB', /\bmongodb\b/i],
  ['cli', 'yargs', /\byargs\b/i],
  ['cli', 'commander', /\bcommander\b/i],
  ['cli', 'Cobra', /\bcobra\b/i],
  ['cli', 'clap', /\bclap\b/i],
  ['cli', 'Click', /\bclick\b/i],
  ['cli', 'Typer', /\btyper\b/i],
  ['cli', 'argparse', /\bargparse\b/i],
];

const SENSITIVE_FILE =
  /^(?:\.env(?:\..*)?|.*\.(?:pem|key|p12|pfx|crt)|id_rsa.*|credentials|secrets?)$/i;

export function scanProjectSignals(root: string): ProjectSignals {
  const languages: Record<string, number> = {};
  const manifests = new Set<string>();
  const dependencies = new Set<string>();
  const scripts = new Set<string>();
  const bins = new Set<string>();
  const signals: ProjectSignals['signals'] = {
    aiAgents: [],
    llm: [],
    api: [],
    browserAutomation: [],
    testing: [],
    data: [],
    cli: [],
  };
  const signalSets = Object.fromEntries(
    Object.keys(signals).map((key) => [key, new Set<string>()]),
  ) as Record<keyof ProjectSignals['signals'], Set<string>>;

  let fileCount = 0;
  let reads = 0;
  let published = false;

  const walk = (dir: string, depth: number): void => {
    if (depth > MAX_DEPTH || fileCount >= MAX_FILES) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (fileCount >= MAX_FILES) return;
      const path = join(dir, entry.name);
      const rel = relative(root, path);

      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        walk(path, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;
      if (SENSITIVE_FILE.test(entry.name)) continue;

      fileCount += 1;
      const ext = extname(entry.name).toLowerCase();
      const language = LANGUAGE_BY_EXT[ext];
      if (language) languages[language] = (languages[language] ?? 0) + 1;

      if (/(?:^|\/)(?:agents?|prompts?)(?:\/|\.)/i.test(rel)) {
        signalSets.aiAgents.add('agent prompt files');
      }
      if (/(?:^|\/)(?:cmd|bin)(?:\/|$)/i.test(rel) && ext === '.go') {
        bins.add('cmd');
      }

      const isManifest =
        MANIFESTS.has(entry.name.toLowerCase()) ||
        entry.name.toLowerCase().endsWith('.csproj');
      if (isManifest) {
        manifests.add(rel);
        readManifest(path, entry.name.toLowerCase(), {
          addDependency: (value) => dependencies.add(value),
          addScript: (value) => scripts.add(value),
          addBin: (value) => bins.add(value),
          markPublished: () => {
            published = true;
          },
        });
      }

      const shouldRead =
        isManifest ||
        (SOURCE_EXTENSIONS.has(ext) && !entry.name.startsWith('.'));
      if (!shouldRead || reads >= MAX_READS) continue;

      const text = readText(path);
      if (!text) continue;
      reads += 1;
      const haystack = `${rel}\n${text}`;
      for (const [key, label, pattern] of SIGNAL_PATTERNS) {
        if (pattern.test(haystack)) signalSets[key].add(label);
      }
      if (entry.name.toLowerCase() === 'package.json') {
        const bin = extractPackageBin(text);
        for (const name of bin) bins.add(name);
        if (bin.length > 0) published = true;
      }
    }
  };

  walk(root, 0);

  return {
    fileCount,
    languages: sortRecord(languages),
    manifests: [...manifests].sort().slice(0, 20),
    dependencies: [...dependencies].sort().slice(0, 60),
    scripts: [...scripts].sort().slice(0, 30),
    bins: [...bins].sort().slice(0, 20),
    published,
    signals: Object.fromEntries(
      Object.entries(signalSets).map(([key, values]) => [
        key,
        [...values].sort(),
      ]),
    ) as ProjectSignals['signals'],
  };
}

interface ManifestSink {
  addDependency: (value: string) => void;
  addScript: (value: string) => void;
  addBin: (value: string) => void;
  markPublished: () => void;
}

function readManifest(
  path: string,
  name: string,
  sink: ManifestSink,
): void {
  const text = readText(path);
  if (!text) return;

  if (name === 'package.json') {
    try {
      const data = JSON.parse(text) as {
        name?: string;
        private?: boolean;
        bin?: Record<string, string> | string;
        scripts?: Record<string, string>;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
        peerDependencies?: Record<string, string>;
      };
      for (const group of [
        data.dependencies,
        data.devDependencies,
        data.peerDependencies,
      ]) {
        for (const dependency of Object.keys(group ?? {})) {
          sink.addDependency(dependency);
        }
      }
      for (const script of Object.keys(data.scripts ?? {})) {
        sink.addScript(script);
      }
      if (typeof data.bin === 'string') {
        sink.addBin(data.name ?? 'bin');
        sink.markPublished();
      } else {
        for (const bin of Object.keys(data.bin ?? {})) {
          sink.addBin(bin);
          sink.markPublished();
        }
      }
      if (data.name && data.private !== true) sink.markPublished();
    } catch {
      // Ignore malformed manifests.
    }
    return;
  }

  if (name === 'go.mod') {
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('module ')) sink.markPublished();
      const match = trimmed.match(
        /^(?:require\s+)?([a-z0-9.-]+\.[a-z]{2,}\/[^\s]+)/i,
      );
      if (match) sink.addDependency(match[1]!);
    }
    return;
  }

  if (name === 'requirements.txt') {
    for (const line of text.split('\n')) {
      const dependency = line.replace(/#.*$/, '').trim().split(/[<>=~! ]/)[0];
      if (dependency) sink.addDependency(dependency);
    }
    return;
  }

  if (name === 'pyproject.toml' || name === 'cargo.toml') {
    for (const line of text.split('\n')) {
      const match = line.match(/^\s*["']?([a-zA-Z0-9_.-]+)["']?\s*=/);
      if (match && !['name', 'version', 'edition', 'description'].includes(match[1]!)) {
        sink.addDependency(match[1]!);
      }
    }
    if (/\[\[bin\]\]|console_scripts/i.test(text)) sink.markPublished();
    return;
  }

  if (name === 'composer.json') {
    try {
      const data = JSON.parse(text) as {
        require?: Record<string, string>;
        'require-dev'?: Record<string, string>;
      };
      for (const group of [data.require, data['require-dev']]) {
        for (const dependency of Object.keys(group ?? {})) {
          sink.addDependency(dependency);
        }
      }
    } catch {
      // Ignore malformed manifests.
    }
    return;
  }

  if (name === 'pom.xml' || name === 'build.gradle' || name === 'build.gradle.kts') {
    for (const match of text.matchAll(/<artifactId>([^<]+)<\/artifactId>|(?:implementation|api)\s+["']([^"']+)["']/g)) {
      const dependency = (match[1] ?? match[2] ?? '').trim();
      if (dependency) sink.addDependency(dependency);
    }
    return;
  }

  if (name === 'gemfile') {
    for (const match of text.matchAll(/^\s*gem\s+["']([^"']+)["']/gm)) {
      if (match[1]) sink.addDependency(match[1]);
    }
  }
}

function extractPackageBin(text: string): string[] {
  try {
    const data = JSON.parse(text) as {
      name?: string;
      bin?: Record<string, string> | string;
    };
    if (typeof data.bin === 'string') return [data.name ?? 'bin'];
    return Object.keys(data.bin ?? {});
  } catch {
    return [];
  }
}

function readText(path: string): string {
  try {
    if (statSync(path).size > MAX_BYTES) return '';
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}

function sortRecord(value: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(value).sort(([, a], [, b]) => b - a),
  );
}
