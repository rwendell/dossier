# Setup and configuration

Install dossier, create the data files, and resolve paths and fonts.

## Requirements

- Node.js 20 or newer.
- An OpenRouter API key for agents that research the web, and optionally an
  OpenCode Go API key for agents without tools. See
  [Model backends](#model-backends).
- Chrome for PDF rendering and Upwork page/profile fetching. Puppeteer can
  download one.
- `aube` for global installation and the source scripts.
- `gh` with `gh auth login` for GitHub project sync.
- A system serif font, or let dossier download a fallback.

## Install

```bash
aube add -g @rwendell/dossier
dossier --version
```

Aube links the `dossier` binary into `~/.local/share/aube/bin`. Make sure that
directory is on `PATH`.

From a source checkout:

```bash
aube install
aube run dev -- --help
```

## Initialize

```bash
dossier init
```

This creates the XDG data and config directories and copies the example files.
Existing career and freelance files are kept unless you pass `--force`.
`config.yml` is never overwritten.

Import an existing JSON Resume:

```bash
dossier init --from ~/Documents/resume.json
dossier init --from ~/Documents/resume.json --force
```

The import maps `basics`, `work`, `projects`, `skills`, and `education` into
`career.yml`. Contact details and location go to `career.private.yml`.

Legacy `proposal.yml` and `upwork.yml` files are copied to `freelance.yml` when
`freelance.yml` does not exist.

## Data layout

```text
~/.local/share/dossier/
  career.yml
  career.private.yml
  freelance.yml
  examples/

~/.config/dossier/
  config.yml

~/.cache/dossier/
  confirmed-facts.json           # gap fact bank saved by the picker
  github.json                    # synced GitHub/org repos
  local-projects.json            # scanned XDG projects dir
  fonts/                         # fallback serif
  logs/                          # debug prompts and raw output
  precursors/resume-*.json       # JSON Resume behind each PDF
  traces/resume-*.trace.json     # evidence trace for each resume
  tailor/<slug>/                 # layout measurement scratch
```

`career.yml` is the hand-edited source of truth. It holds identity, summary,
roles, projects, ranking, education, skills, generation rules, and project sync
settings. `career.private.yml` overlays private values such as name, contact
details, and location. `freelance.yml` holds proposal defaults.

Examples are installed to `~/.local/share/dossier/examples/`:

```text
career.example.yml
career.private.example.yml
freelance.example.yml
config.example.yml
```

## Cache location

The cache is mode-aware:

- a source checkout uses `<repo>/.cache`
- an installed package uses `~/.cache/dossier`
- `cache.mode` and `cache.dir` in `config.yml` can override the default
- `--cache-mode`, `--cache-dir`, `--dev`, and `--release` work on every command
- `DOSSIER_CACHE_MODE`, `DOSSIER_CACHE_HOME`, and `DOSSIER_DEV` are environment
  overrides

Precedence is CLI, then `config.yml`, then environment, then auto detection.

```bash
dossier --cache-mode dev proposal job.md
dossier --cache-mode release proposal job.md
dossier --cache-dir /tmp/dossier-cache proposal job.md
dossier --dev proposal job.md
dossier --release proposal job.md
```

`dossier paths` prints the resolved mode, cache source, and cache path.
`dossier clean` removes the active cache, including `confirmed-facts.json`.

## Machine config

```yaml
# ~/.config/dossier/config.yml
output:
  dir: ""               # empty = current directory
  open: true            # open the tailored PDF when finished

cache:
  mode: auto            # auto | dev | release
  dir: ""               # optional explicit path; overrides mode

theme: jsonresume-theme-straightforward
provider: auto

# Optional per-agent provider overrides. Unlisted agents use provider above.
routing: {}
```

`DOSSIER_OUTPUT_DIR` overrides `output.dir`. `DOSSIER_PROVIDER` overrides
`provider`.

## Model backends

Dossier calls model APIs directly. OpenRouter is the default backend and gives
research agents web search and fetch through OpenRouter server tools. OpenCode
Go is supported for agents that do not use tools, such as the auditor and
bullet writer. OpenCode Go direct calls use a Console API key, not the TUI
sign-in.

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
everything for one run.

`dossier setup` stores keys in `~/.config/dossier/auth.json` (mode 0600) after
validating them; environment variables still take precedence. If no key is
configured, the first model command opens the same wizard. `dossier doctor`
checks the configured keys and validates them with the providers.

## PDF fonts

Themes ask for a specific font family. On a minimal Linux install or a fresh
WSL image, fontconfig can resolve even `serif` to a symbol font, which makes the
PDF render as symbols. Dossier checks the rendered font and, when it resolves to
a symbol font, downloads a metric-compatible serif (Tinos, OFL) into the cache.

```bash
dossier fonts              # show the system font and fallback status
dossier fonts --install    # download the fallback now
dossier fonts --force      # download it again
```

Installing a real serif font is preferable and keeps the theme's intended look:

```bash
sudo apt install fonts-liberation   # Debian/Ubuntu/WSL
```

## Health checks

```bash
dossier paths
dossier doctor
```

`paths` prints resolved data, config, cache, and output paths. `doctor` checks
Node, the model API keys, Chrome, and parses `career.yml`, `config.yml`, and
`freelance.yml`. It also prints the active cache mode and the confirmed facts
status. Status lines use `[ok]`, `[warn]`, `[error]`, and `[info]`.

## New device

```bash
# 1. Install the tools.
aube add -g @rwendell/dossier
dossier setup
dossier --version
dossier paths

# 2. Restore config, then create the data files.
chezmoi apply
dossier init
```

Put your data in place:

```text
~/.local/share/dossier/career.yml
~/.local/share/dossier/career.private.yml
~/.local/share/dossier/freelance.yml
```

Or import a JSON Resume:

```bash
dossier init --from ~/Documents/resume.json
```

Then:

```bash
dossier sync            # GitHub/org repos and local projects
dossier fonts --install # only if the system has no usable serif
dossier doctor          # everything should be ok
```

Secrets to recreate:

| Secret | Where | Used for |
| --- | --- | --- |
| `gh auth login` | device | GitHub repo sync |
| `OPENROUTER_API_KEY` | `dossier setup` auth file or environment | default model calls and web research |
| `OPENCODE_API_KEY` | `dossier setup` auth file or environment | optional no-tool agents |
| `GIST_TOKEN` | json-resume repo secret | mirroring published JSON to the gist |

`config.yml` is owned by chezmoi. Re-add it after local edits:

```bash
chezmoi add ~/.config/dossier/config.yml
```

## Publishing

Dossier does not publish resumes. Generated JSON goes to the current directory
or `--out`; copy it into the `json-resume` checkout, which validates, builds,
and publishes the site.
