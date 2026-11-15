# Proposals and answers

Write Upwork proposals and application answers from the same fact bank used for
resumes.

## Proposal

```bash
dossier proposal 'https://www.upwork.com/jobs/...'
dossier proposal job.md --rate 85 --availability "20 hrs/week, UK overlap"
dossier proposal job.md -q "How would you approach the first two weeks?"
dossier proposal job.md --profile 'https://www.upwork.com/freelancers/~...'
```

Important flags:

| Flag | Effect |
| --- | --- |
| `--out <dir>` | Output directory (default: current directory) |
| `--name <suffix>` | Add a suffix to the filename |
| `-q, --question <text\|file>` | Screening question; repeatable |
| `--questions <file>` | One question per line |
| `-H, --hint <text>` | Positioning or tone guidance; repeatable |
| `--rate <number>` | Hourly rate or fixed bid |
| `--rate-type <hourly\|fixed>` | Rate type |
| `--no-rate` | Keep the rate out of the proposal text |
| `--timeline <text>` | Delivery timeline |
| `--availability <text>` | Availability |
| `--profile <url>` | Public Upwork profile for defaults |
| `--no-profile` | Ignore `profile.url` from `freelance.yml` |
| `--refresh` | Refresh the cached public profile |
| `--no-copy` | Do not copy the proposal to the clipboard |
| `--debug` | Save the prompt and raw model output |

## Freelance defaults

`~/.local/share/dossier/freelance.yml` holds proposal defaults. The installed
example at `~/.local/share/dossier/examples/freelance.example.yml` has the full
list. A minimal version:

```yaml
profile:
  url: ""

rate:
  type: hourly
  amount: 85
  currency: USD

minHourlyRate: 85
availability: "20-30 hrs/week; UK overlap until 6pm GMT"
timeline: ""

proposal:
  targetWords: 180
  minWords: 120
  maxWords: 260
  maxChars: 5000
  includeRate: false
  includeAvailability: true

preferredSamples: []
```

CLI flags override these values. The public profile supplies identity, location,
rate, skills, and portfolio defaults when `profile.url` is set.

## Outputs

```text
./proposal-<slug>.md
./proposal-<slug>.json
```

The Markdown is paste-ready. The JSON holds the job, profile, answers, claims,
evidence, gaps, and fit. Use `--out` to write elsewhere and `--name` to keep
variants. The proposal is copied to the clipboard by default; `--no-copy`
disables that.

## Questions and hints

`-q` accepts text or a file and can be repeated. `--questions` reads one
question per line. `-H` adds positioning or tone guidance. Questions are saved
in the proposal JSON; hints shape the generation and are not saved.

## Answer

```bash
dossier answer -q 'Why is this role a good fit?'        # uses the last job
dossier answer 'Why is this role a good fit?'           # same, positional
dossier answer job.md -q 'Why is this role a good fit?' # explicit job
dossier answer job.md -q question.txt --hint 'Emphasize the Kafka work'
```

With no job argument, `answer` reuses the most recent job from `tailor` or
`proposal` (`<cache>/last-job.json`). If that file is missing, it reconstructs
the job from the newest tailored resume in the precursor cache.

With one positional and no `-q`, the positional is the question. A positional
that is a URL or an existing file is treated as the job source, so a question is
required then.

Answers are written to `./answer-<slug>.<question>.md` and `.json`, and copied
to the clipboard by default. `--no-copy` disables that.

## Reuse of a tailored resume

If a tailored resume for the same slug exists in the precursor cache with its
trace, `proposal` and `answer` use it as the primary framing automatically.

## Upwork fetching

Public `/jobs/...` URLs use the headless Chrome fallback. Saved-jobs modal URLs
(`/nx/search/jobs/saved/details/...`) and search URLs need your logged-in
session and are rejected. If Upwork shows a Cloudflare check, save the job text
to a file and pass that instead.

`proposal` reads the configured public profile from `profile.url` in
`freelance.yml`, or one passed with `--profile`. The profile is cached
indefinitely because scraping Upwork is fragile; `--refresh` fetches it again.
`tailor` and `answer` only fetch a profile when you pass `--profile` yourself.

## Verification

Proposal and answer generation use the same evidence verification as tailoring.
Claims must trace to the fact bank or project evidence. Generic sales phrases
are reported as warnings; add your own to `bannedPhrases` in `freelance.yml`.
