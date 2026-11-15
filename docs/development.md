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

Dossier ships project-local agents in `agents/`. On startup they are installed
to the runtime directory:

```text
<cache>/opencode/.opencode/agents/
```

OpenCode is invoked with that cache directory as its working directory, so the
`dossier-*` agents do not appear in your global OpenCode TUI.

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
