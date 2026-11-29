# Projects and ranking

Sync project metadata and understand why a project appears in a document.

## Sync

```bash
dossier sync          # same as `sync all`
dossier sync github   # requires gh auth login
dossier sync local    # scans the XDG projects dir
dossier sync all
```

`sync github` lists personal repos and org repos you contributed to, then
rescans local projects unless `--skip-local` is passed. `sync local` records
READMEs, manifests, languages, local commit subjects, and remote URLs.

Sync writes cached metadata to:

```text
<cache>/github.json
<cache>/local-projects.json
```

Flags:

| Flag | Effect |
| --- | --- |
| `--user <name>` | GitHub username override |
| `--root <dir>` | Local projects root (default: XDG projects dir, then `~/Projects`) |
| `--limit <n>` | Maximum repos per GitHub owner |
| `--readme-chars <n>` | README characters to keep |
| `--public-only` | Exclude private org repositories |
| `--skip-orgs` | Only sync personal GitHub repositories |
| `--skip-local` | Do not scan local projects after GitHub sync |

The root defaults to the XDG projects directory: `$XDG_PROJECTS_DIR`, then
`XDG_PROJECTS_DIR` in `~/.config/user-dirs.dirs`, then an existing
`~/projects`, then `~/Projects`. Pin it in `career.yml` or per run:

```yaml
local:
  root: ~/Projects
```

`--root` wins over `local.root`.

## Code signals

Local sync extracts deterministic signals from manifests and source files:
language counts, dependencies, scripts, bins, published status, and capability
markers for AI agents, LLM usage, APIs, browser automation, tests, data systems,
and CLI tooling.

These summaries are sent to the preflight and tailor prompts as
`<code_signals>`. Raw source and secret files are not sent. The scan skips
`node_modules`, `.git`, build output, caches, and sensitive files such as `.env`
and private keys.

`dossier` and `json-resume` are excluded from local scanning by default so the
tooling does not rank itself as a portfolio project. Add them to `local.include`
in `career.yml` if you want them included:

```yaml
local:
  include: [dossier]
```

## Ranking

Candidate ranking is keyword overlap against the job description. Structural
matches (name, description, topics, languages, local commits) are weighted much
more than README matches. A project needs at least one structural match to be
used as a candidate. README-only matches are shown by `score` but skipped,
because prose overlap is usually incidental.

`score` explains retrieval. The model makes the selection from the ranked
candidate list, which holds 12 projects by default, and chooses the two or three
that actually support the job's requirements. A high score alone does not mean
a project is relevant.

```bash
dossier score job.md
dossier score job.md --limit 20
```

Each line shows the total score followed by `strong:` (structural) and
`readme:` (prose-only) matches.

## Preferred projects

Rank projects manually by adding `preferredProjects` to `career.yml`. Entries
can be project names, repository names (`owner/repo` or `repo`), or evidence ids
such as `github:meal-planner` or `local:sql-tools`.

```yaml
preferredProjects:
  - rwendell/meal-planner
  - dossier
```

Preferred projects are listed first when they match the job, and the model is
told the order is intentional. The list is a soft preference: a project with no
structural match is still skipped.

## Cached candidates

`proposal`, `answer`, and `tailor` automatically use cached candidates when
present. Run a sync after adding repositories or changing READMEs.
