# dossier
<img width="50%" alt="image (1)" src="https://github.com/user-attachments/assets/239db825-0a1e-4f92-8229-774d85cc25c5" />

Grounded resumes, application answers, and Upwork proposals from one local
career fact bank.

Dossier checks generated documents against evidence in your career data. That
data stays in XDG directories, and the published resume site stays in a separate
`json-resume` checkout.

## Quick start

Requirements: Node.js 20 or newer, an authenticated `opencode` (default) or
`pi`, Chrome (Puppeteer can download one), and `aube`. Install `gh` only if you
want GitHub project sync.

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

Dossier writes generated files to the current directory. A job-tailored resume
is `resume-<slug>.pdf`. A generic resume is `FirstNameLastName-Resume.pdf`, such
as `RyanWendell-Resume.pdf`; its JSON Resume and evidence trace stay in the
cache.

### Agent harness

Dossier runs its agents through OpenCode by default. To use Pi for one run:

```bash
dossier --harness pi tailor 'https://www.upwork.com/jobs/...'
```

Or export it for the shell:

```bash
export DOSSIER_HARNESS=pi
```

The Pi harness needs `pi` on `PATH`. Its research agents are restricted to
`web_search` and `web_fetch`; install a Pi package that provides those tools,
such as `pi-web-access`. `dossier doctor` checks the selected harness.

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
   prompts receive those summaries. Raw source and secret files stay local.
3. Generated claims carry evidence ids. Dossier checks dates, numbers, and
   evidence coverage against those ids.
4. After drafting, an interactive audit checks redundancy, grounding, bullet
   quality, and page fit. Apply its fixes, keep the draft, or steer another pass.
5. Gap analysis is advisory. Dossier reports remaining gaps after it generates
   the resume, and the resume remains usable.

## Data locations

| Path | Contents |
| --- | --- |
| `~/.local/share/dossier/career.yml` | Career facts, projects, skills, rules |
| `~/.local/share/dossier/career.private.yml` | Name, contact details, location |
| `~/.local/share/dossier/freelance.yml` | Proposal defaults |
| `~/.config/dossier/config.yml` | Theme, provider, output, cache |
| `~/.cache/dossier/` | Regenerable cache: synced projects, logs, precursors, traces |
| `~/.cache/dossier/pi/` | Pi system prompts generated from `agents/` |
| `~/.cache/dossier/confirmed-facts.json` | Facts you confirm in the gap picker |

A source checkout uses `<repo>/.cache` instead. Run `dossier paths` to see the
active paths.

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

Publishing stays in the separate `json-resume` checkout. Copy the generated JSON
there, and that repo validates and publishes it.
