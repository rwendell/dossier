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
| `--questions <file\|->` | Application questions from a file or stdin |
| `--edit-questions` | Force the question editor |
| `--no-edit-questions` | Do not open the editor when no questions are supplied |
| `-H, --hint <text>` | Positioning or tone guidance; repeatable |
| `--rate <number>` | Hourly rate or fixed bid |
| `--rate-type <hourly\|fixed>` | Rate type |
| `--no-rate` | Keep the rate out of the proposal text |
| `--rate-increase-frequency <text>` | Rate increase frequency, e.g. "6 months" |
| `--rate-increase-percent <number>` | Rate increase percent, e.g. 5 |
| `--timeline <text>` | Delivery timeline |
| `--availability <text>` | Availability |
| `--profile <url>` | Public Upwork profile for defaults |
| `--no-profile` | Ignore `profile.url` from `freelance.yml` |
| `--refresh` | Refresh the cached public profile |
| `--no-copy` | Do not copy the proposal to the clipboard |
| `--no-prompt` | Skip the interactive gap picker |
| `--no-preflight` | Skip the pre-generation gap analysis |
| `--no-open` | Do not open the proposal Markdown |
| `--debug` | Save the prompt and raw model output |

## Gap preflight

Before generating a proposal, an interactive run analyzes the job against the
fact bank. Selected gaps are saved as acknowledged facts with a short
justification. The justification is stored in `<cache>/confirmed-facts.json` as
context, and the gap is suppressed in future preflights.

Use `--no-preflight` to skip the analysis or `--no-prompt` to skip only the
picker. The same flow runs before `dossier answer`.

## Application questions

Upwork application pages need your authenticated session, so dossier does not
fetch the question boxes from the apply URL. Paste them into the proposal run:

```bash
dossier proposal job.md --questions application.md
dossier proposal job.md --questions -
```

With `--questions -`, paste the boxes and press Ctrl-D. The parser accepts one
question per line, blank-line-separated blocks, Markdown headings, and numbered
or bulleted lists. `-q` accepts the same text or a file and can be repeated.

In an interactive terminal, omitting `-q` and `--questions` opens `$EDITOR`,
like `git commit` without `-m`:

```bash
dossier proposal job.md
```

The editor opens a temporary file named `PROPOSAL_QUESTIONS`. It is created
fresh for each run, read after you save, and deleted immediately. Nothing is
kept in the cache. Lines starting with `#` are comments and ignored. Use
`--no-edit-questions` to skip the editor, or `--edit-questions` to force it when
inline questions are also supplied.

`-q` stays the inline path, like `git commit -m`. It accepts one shell argument,
so newlines work when quoted, and it can be repeated:

```bash
dossier proposal job.md -q 'Which AI tools do you use?'
dossier proposal job.md -q $'Question one?\nQuestion two?'
dossier proposal job.md -q 'Question one?' -q 'Question two?'
```

No commas are needed. `--questions -` reads stdin directly, and
`--questions <file>` reads a file.

The questions are passed to the proposal agent as `<screening_questions>`, and
the answers are written to `screening_answers` in the order supplied.

The bid rate, availability, and timezone come from your profile, `freelance.yml`,
and CLI flags. The optional rate-increase schedule is a form setting, not part
of the proposal text; leave it blank in Upwork unless you want to offer one.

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

rateIncrease:
  frequency: "6 months"
  percent: 5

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

The Markdown is a copy-paste reference:

```markdown
# Terms

| Term | Value |
| --- | --- |
| Hourly rate | $40.00/hr |
| Freelancer service fee (10%) | $4.00/hr |
| You'll receive | $36.00/hr |
| Rate increase | 5% every 6 months |

# Cover Letter

<proposal text>

# <Question>

<answer>
```

If the job requires a specific opening word or phrase, it stays as the first
line of the cover letter, not as a heading. The JSON holds the job, profile,
answers, claims, evidence, gaps, and fit. Use `--out` to write elsewhere and
`--name` to keep variants. The proposal is copied to the clipboard by default;
`--no-copy` disables that. The Markdown opens automatically unless you pass
`--no-open`.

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
to the clipboard by default. `--no-copy` disables that. The Markdown opens
automatically unless you pass `--no-open`.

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
