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
for mode and permissions. The direct backend reads the prompt in memory and maps
web permissions to OpenRouter server tools; it creates no runtime agent files.
OpenRouter receives `openrouter:web_search` and `openrouter:web_fetch`, while
OpenCode Go is used only for agents with no tools.

`src/llm/runner.ts` defines `AgentSpec`; `src/llm/providers.ts` resolves the
model chain and calls `src/llm/direct.ts`. Add provider-specific behavior in the
direct clients, not in the prompts.

Auto routing uses the agent's tool policy: web-tool agents stay on OpenRouter,
while no-tool agents try OpenCode Go first when an OpenCode key is configured,
then fall back to OpenRouter. Per-agent overrides live in `config.yml` under
`routing`; unlisted agents use the top-level `provider`. An explicit
`--provider` wins. The model is explicit; OpenRouter's auto-router is not used.

Keys come from `OPENROUTER_API_KEY` / `OPENCODE_API_KEY` or
`~/.config/dossier/auth.json`. The first model run opens a setup wizard when
neither is configured; `dossier setup` reruns it.

The direct backend requires `OPENROUTER_API_KEY` for web research and
`OPENCODE_API_KEY` for no-tool runs on OpenCode Go. `dossier doctor` validates
the keys it finds.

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
tests, and build, then publishes with npm trusted publishing (OIDC), so no npm
token is needed. The package's trusted publisher on npmjs.com must point at this
repository and `release.yml`.

## Publishing resumes

Publishing stays in the separate `json-resume` checkout. Dossier writes the JSON
Resume precursor; copy it into that repo, then run its validate, build, and
publish scripts.
