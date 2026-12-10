# Development and release

Work on the source checkout, test changes, and publish a release.

## Source setup

```bash
aube install
aube run dev -- --help
```

## Checks

```bash
aube run typecheck
aube run test
aube run build
```

`typecheck` runs `tsc --noEmit` and the test TypeScript config. `test` runs
Vitest. `build` writes `dist/`.

## Agents

Dossier keeps one prompt per agent in `agents/`, with a small frontmatter block
for mode, step limit, and permissions. The OpenCode adapter installs the files
to the runtime directory:

```text
<cache>/opencode/.opencode/agents/
```

OpenCode is invoked with that cache directory as its working directory, so the
`dossier-*` agents do not appear in your global OpenCode TUI. The Pi adapter
strips the frontmatter, writes the prompt body to `<cache>/pi/<agent>.md`, and
passes it with `--append-system-prompt`.

Both adapters receive the same `AgentSpec`; `src/llm/harness.ts` selects the
adapter from `--harness` or `DOSSIER_HARNESS`. Add harness-specific behavior in
the adapter, not in the prompts.

The Pi adapter does not enforce the frontmatter `steps` limit yet; the per-run
timeout bounds the work. A turn-count abort can be added when Dossier moves to
the Pi SDK.

## Global binary during development

Link the checkout and rebuild after code changes:

```bash
aube run build
aube add -g "@rwendell/dossier@link:$PWD"
```

The installed binary points at `dist/cli/index.js`.

## Release

```bash
aube login --registry https://registry.npmjs.org/ --scope @rwendell
aube publish --access=public
```

Pushing a `v*` tag runs `.github/workflows/release.yml`, which runs typecheck,
tests, and build, then publishes with the `NPM_TOKEN` repository secret.

## Publishing resumes

Publishing stays in the separate `json-resume` checkout. Dossier writes the JSON
Resume precursor; copy it into that repo, then run its validate, build, and
publish scripts.
