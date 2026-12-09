# Tailoring and gaps

Run `dossier tailor`, resolve evidence gaps, and verify the result.

## Command

```bash
dossier tailor 'https://www.upwork.com/jobs/...'
dossier tailor job.md --out ~/Documents/resumes
dossier tailor --generic
dossier tailor                 # no job source -> generic resume
```

Useful flags:

| Flag | Effect |
| --- | --- |
| `--out <dir>` | Output directory (default: current directory) |
| `--name <suffix>` | Add a suffix to the filename |
| `--generic` | Build a general-purpose resume |
| `--profile <url>` | Enrich basics from a public profile |
| `--no-profile` | Ignore `--profile` |
| `--theme <package>` | Override the JSON Resume theme |
| `--title`, `--company`, `--url`, `--description` | Set or override job fields |
| `--provider`, `--model`, `--timeout` | Control the model call |
| `--refresh` | Refresh the cached public profile |
| `--no-render` | Write JSON and trace only |
| `--no-open` | Do not open the PDF |
| `--no-prompt` | Skip the gap picker |
| `--no-preflight` | Skip the pre-generation gap analysis |
| `--no-audit` | Skip the interactive editorial audit |
| `--debug` | Save the prompt and raw model output |

## Tailoring run

The PDF is rendered with `resumed` and the configured theme. Dossier measures it
in print layout and automatically trims highlights, projects, skills, and
summary until it fits on one page. When the page is too sparse, it fills from
unused fact-bank achievements.

The PDF opens when the run finishes. Disable that with `--no-open`, or set
`output.open: false` in `config.yml`.

Long-running steps show a spinner on stderr. It is disabled when stderr is not a
TTY or when `CI` is set. `DOSSIER_NO_SPINNER=1` disables it explicitly.

`--debug` writes the prompt and raw model output to `<cache>/logs/`. The
measurement scratch file stays in `<cache>/tailor/<slug>/`. These files never
land in the output directory, and `dossier clean` removes them.

## Audit pass

After the draft passes evidence verification, an interactive `tailor` run asks
the auditor to review it. The auditor reports redundancy, unsupported claims,
weak bullets, and missing evidenced content. Apply its fixes, keep the current
draft, or type a steer for another pass. The audit keeps the draft's size and
trace coverage; edits that fail verification are discarded. Pass `--no-audit`
to skip it.

On WSL the PDF is handed to the Windows default handler (`wslview`, then
PowerShell `Start-Process`, then `cmd /c start`). Shell aliases and functions are
not visible to spawned processes, so dossier does not rely on them.

Tailoring never fetches a freelance profile on its own. Identity, contact
details, and location come from `career.yml` and `career.private.yml`. Pass
`--profile <url>` only when you explicitly want to enrich basics from a public
profile.

## Skills

The skills section is a curated subset of `skillGroups` in `career.yml`. A
keyword must name a specific technology, tool, platform, protocol, or named
practice. Capability categories and quality nouns such as Observability,
Automation, Testing, Documentation, Collaboration, Delivery, and Developer Tools
are filtered out, as are hardware interfaces such as USB. Those terms can still
appear in bullets.

## Gap resolution

Before generating a resume, an interactive `tailor` run analyzes the job against
the fact bank and project candidates. Unresolved gaps are shown in a checkbox
picker. The analysis is advisory and never blocks generation.

For each selected gap, choose where it belongs:

- **Skills only**: add keywords to the skill groups.
- **Summary / framing**: use the gap in the summary.
- **Role or project**: attach a highlight to that entry.
- **Acknowledge only**: remember the gap without adding a bullet.

For skills targets, the picker suggests keywords. Edit the comma-separated list
if the suggestion is too broad.

For role, project, and summary targets, describe what you actually did. Dossier
generates bullet options; pick one, edit your own, or use your description as
written. The original job requirement is stored separately as `requirement`, so
the selected bullet is rewritten as your experience instead of copied from the
job post. If the answer reads like a note to yourself rather than a claim, Dossier
records the gap as acknowledged instead of creating a bullet.

For project or role targets, the model merges a new detail into an existing
highlight when the feature is already covered. It preserves the existing unique
details and appends the new detail as a second sentence. It removes only
repeated project names, technology lists, or scope.

Choose **Acknowledge only** when existing evidence already covers the gap but
you do not want another bullet. The gap is remembered and suppressed in future
preflight analyses, and it never appears in the resume, prompts, or evidence
map.

If a terminal loses arrow-key handling after the model call, set
`DOSSIER_SIMPLE_PROMPTS=1` to use numbered line-based choices instead of the
selector.

## Gap fact bank

Confirmed facts and acknowledged gaps are stored in:

```text
<cache>/confirmed-facts.json
```

For an installed dossier that is `~/.cache/dossier/confirmed-facts.json`. In a
source checkout it is `<repo>/.cache/confirmed-facts.json`. `dossier paths`
prints the active cache, and `dossier doctor` prints the active file and saved
count.

The file holds every fact saved by the picker, including `target: skills`,
`target: summary`, `target: role:<id>`, `target: project:<id>`, and
`target: acknowledged`. Facts marked `merged: true` are already folded into
`career.yml`. They stay in the file for trace verification but are excluded
from the prompt and from synthetic role/project injection.

Because the file lives in the cache, `dossier clean` removes it, and confirmed
facts do not sync to other devices. Put facts you want to keep permanently in
`career.yml` or `career.private.yml`. After a clean, you can run the picker again
or add the fact directly to the fact bank:

```yaml
confirmed:
  - id: python
    text: Python
    skills: [python]
    target: skills
```

Confirmed facts are self-asserted. They can support skills, tools, and summary
framing, but not employers, titles, dates, metrics, or scope.

## Evidence and transferable terms

The preflight treats documented skills, project languages, confirmed facts, and
`transferable` terms as evidence. Add a transferable term when a requirement is
adjacent to a project but worded differently:

```yaml
transferable:
  - evidence: nt-kafka
    terms: [Distributed Systems, High-Scale Data Processing]
  - evidence: github:dossier
    terms: [Developer Tools, CLI Tooling, High Agency, Adaptable]
```

The term keeps the requirement out of the gap picker and gives the tailor agent
the same mapping.

## Verify

```bash
dossier verify ./resume-acme.json
dossier verify ./resume-acme.pdf
dossier verify acme-engineer
```

`verify` checks JSON Resume schema, trace coverage, evidence ids, dates, numbers,
excluded skills, and the PDF page count. It finds the cached JSON Resume and
trace for a PDF or slug, so a PDF alone is enough.

It also warns when multiple highlights start with the same verb or when a verb
family such as build, built, and building repeats across the resume prose.

Numbers must appear in the cited evidence. Total years of experience are the
exception: they are derived from role dates and rounded to the nearest whole
year.

`verify` reports gaps, but only errors stop the command. A generated resume with
remaining gaps is still usable.

## Outputs

```text
./resume-<slug>.pdf          # job-tailored
./FirstNameLastName-Resume.pdf  # generic, e.g. RyanWendell-Resume.pdf
```

The JSON Resume and evidence trace are precursors, not deliverables:

```text
<cache>/precursors/resume-<slug>.json
<cache>/traces/resume-<slug>.trace.json
```

`proposal`, `answer`, and `verify` find them by resume filename.

`dossier clean` removes the cache. Regenerate the resume if you need it again.

## Publishing

Publishing stays in the separate `json-resume` checkout:

```bash
aube run publish -- ~/.cache/dossier/precursors/resume-<slug>.json --name my-resume
```

That repo builds, validates, and publishes the site.
