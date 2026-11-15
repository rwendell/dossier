# dossier

Grounded resumes, application answers, and Upwork proposals from one local
career fact bank.

Your career data stays in XDG directories, and generated documents are checked
against evidence from that data. The published resume site stays in a separate
`json-resume` checkout.

## Quick start

Requirements: Node.js 20 or newer, an authenticated `opencode`, Chrome
(Puppeteer can download one), and `aube`. Install `gh` only if you want GitHub
project sync.

```bash
aube add -g @rwendell/dossier
dossier init
dossier doctor
```

Edit `~/.local/share/dossier/career.yml` and add your contact details in
`career.private.yml`, then run:

```bash
dossier tailor 'https://www.upwork.com/jobs/...'
dossier proposal 'https://www.upwork.com/jobs/...'
dossier answer -q 'Why is this role a good fit?'
```

Generated files land in the current directory. A tailored resume is written as
`resume-<slug>.pdf`. Its JSON Resume and evidence trace stay in the cache.

## Commands

| Command | Purpose |
| --- | --- |
| `dossier tailor [job]` | Build a one-page resume and PDF |
| `dossier proposal [job]` | Write a grounded Upwork proposal |
| `dossier answer [job] -q <question>` | Answer an application question |
| `dossier verify <resume>` | Check schema, evidence, numbers, and page count |
| `dossier sync [github\|local\|all]` | Cache project metadata |
| `dossier score <job>` | Explain project candidate ranking |
| `dossier fonts` | Check or install the PDF fallback font |
| `dossier paths` | Print resolved data, config, and cache paths |
| `dossier doctor` | Check tools and validate local files |
| `dossier clean` | Remove the regenerable cache |

Run `dossier <command> --help` for flags.

## Workflow

1. `career.yml` is the hand-edited source of truth for roles, projects, skills,
   and generation rules.
2. `dossier sync` caches project metadata and deterministic code signals. Model
   prompts receive those summaries, not raw source or secret files.
3. Generated claims carry evidence ids. Dossier checks dates, numbers, and
   evidence coverage against those ids.
4. Gap analysis is advisory. Remaining gaps are reported after generation and
   never block a resume.

## Data locations

| Path | Contents |
| --- | --- |
| `~/.local/share/dossier/career.yml` | Career facts, projects, skills, rules |
| `~/.local/share/dossier/career.private.yml` | Name, contact details, location |
| `~/.local/share/dossier/freelance.yml` | Proposal defaults |
| `~/.config/dossier/config.yml` | Theme, provider, output, cache |
| `~/.cache/dossier/` | Regenerable cache: synced projects, logs, precursors, traces |

A source checkout uses `<repo>/.cache` instead. Run `dossier paths` to see the
active paths.

### Gap fact bank

Facts confirmed in the gap picker are stored in:

```text
<cache>/confirmed-facts.json
```

For an installed copy, the active file is
`~/.cache/dossier/confirmed-facts.json`. In a source checkout it is
`.cache/confirmed-facts.json`. The file also holds gaps marked `merged` or
`acknowledged`. Because it lives in the cache, `dossier clean` removes it. Put
facts you want to keep permanently in `career.yml` or `career.private.yml`.

See [Tailoring and gaps](docs/tailoring.md#gap-resolution) for the picker flow
and target rules.

## Documentation

- [Setup and configuration](docs/setup.md)
- [Tailoring and gaps](docs/tailoring.md)
- [Projects and ranking](docs/projects.md)
- [Proposals and answers](docs/proposals.md)
- [Development and release](docs/development.md)

## Development

```bash
aube install
aube run dev -- --help
aube run typecheck
aube run test
aube run build
```

Dossier does not publish resumes. Generated JSON goes to the separate
`json-resume` checkout, which validates and publishes the site.
