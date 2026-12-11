# dossier
<img width="50%" alt="image (1)" src="https://github.com/user-attachments/assets/239db825-0a1e-4f92-8229-774d85cc25c5" />

Grounded resumes, application answers, and Upwork proposals from one local
career fact bank.

Dossier checks generated documents against evidence in your career data. That
data stays in XDG directories, and the published resume site stays in a separate
`json-resume` checkout.

## Quick start

Requirements: Node.js 20 or newer, an OpenRouter API key for agents that
research the web, optionally an OpenCode Go API key for agents without tools,
Chrome (Puppeteer can download one), and `aube`. Install `gh` only if you want
GitHub project sync.

```bash
aube add -g @rwendell/dossier
dossier init
dossier doctor
```

If no API key is configured, the first model command opens a setup wizard. You
can also run `dossier setup` at any time to add or replace keys.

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

### Model backends

Dossier calls model APIs directly. OpenRouter is the default backend and
provides web search and fetch as server tools. OpenCode Go is supported for
agents that do not use tools, such as the auditor and bullet writer. OpenCode Go
direct calls use a Console API key, not the TUI sign-in.

```bash
export OPENROUTER_API_KEY="..."
export OPENCODE_API_KEY="..."   # optional
```

Routing: agents with web tools use OpenRouter; no-tool agents try OpenCode Go
first when an OpenCode key is configured, then fall back to OpenRouter. The
model is explicit (DeepSeek V4.1 Flash, with a Claude Haiku fallback);
OpenRouter's auto-router is not used.

Override routing per agent in `config.yml`:

```yaml
routing:
  dossier-auditor: go
  dossier-bullet-writer: go
  dossier-tailor: openrouter
```

Unlisted agents use the top-level `provider` setting. `--provider` overrides
everything for one run. Run `dossier setup` to store keys in
`~/.config/dossier/auth.json` (mode 0600); environment variables still take
precedence.

`dossier doctor` checks the configured keys.

## Commands

| Command | Purpose |
| --- | --- |
| `dossier tailor [job]` | Build a one-page resume and PDF |
| `dossier proposal [job]` | Write a grounded Upwork proposal |
| `dossier answer [job] -q <question>` | Answer an application question |
| `dossier setup` | Configure and validate model API keys |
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
| `~/.config/dossier/config.yml` | Theme, provider, routing, output, cache |
| `~/.config/dossier/auth.json` | Stored API keys (mode 0600) |
| `~/.cache/dossier/` | Regenerable cache: synced projects, logs, precursors, traces |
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
