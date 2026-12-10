# Kobayashi

Interview simulator for engineers that runs inside the user's own AI tool. KICKOFF.md is the source
of truth for scope and decisions; read it before starting a milestone. Spike findings: docs/spikes/.

## Architecture in one breath

- `skills/kobayashi/`: markdown that makes the host model the interviewer (conduct, round playbooks, rubrics,
  research, feedback). Interviewer behaviour lives here, never hard-coded in the server.
- `server/`: local MCP server. MCP over stdio to the host; HTTP + WebSocket to the UI. Owns sessions,
  timers, the event log and storage. `src/tools/` one file per MCP tool, `src/engine/` round engine,
  `src/store/` session files.
- `presets/`: preset loops, one folder each (`preset.json`, docs/adr/0005), loaded by the server at
  startup; their scripts reach Claude only.
- `ui/`: localhost simulator page. React + Vite; Monaco (M3), Excalidraw (M4).
- The model never runs inside Kobayashi: no API key, no model calls. A round is `say` then `listen`;
  the model never polls and never tracks time.
- Storage: plain files under `~/.kobayashi/sessions/<session-id>/`. `rounds/<n>/events.jsonl` is the
  append-only source of truth for a round.

## Stack

- TypeScript everywhere, Node 24 (`.nvmrc`), pnpm workspaces (`server`, `ui`, `spikes/*`).
- Node runs `.ts` directly (type stripping): only erasable syntax (no enums, namespaces, parameter
  properties). Relative imports use the `.ts` extension.
- Official MCP TypeScript SDK v2: `@modelcontextprotocol/server` (stdio at `/stdio`, `serveStdio`,
  `registerTool` with `z.object` from `zod/v4`, request context on `ctx.mcpReq`). Not the v1
  `@modelcontextprotocol/sdk`. Check its current docs before writing server code; do not rely on
  memory for SDK, plugin or skill packaging details.
- Ships as one Claude Code plugin (skill + MCP server); see docs/spikes/03-skill-packaging.md.
  Dev loop: `claude --plugin-dir <plugin root>`.
- Two ways to run (docs/adr/0003): `kobayashi` (installed by `just install` as a link in
  ~/.local/bin; same as `just run` / `bin/kobayashi.mjs`) is app mode (Claude Code headless
  with `-p`, the page only; ending the session stops Claude and the server); `just play` is an
  interactive Claude Code session (ending the session leaves Claude running). Both always run on
  the claude.ai login, never an API key: they drop `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN`
  and stop if Claude Code is not logged in (`bin/claude-login.mjs`). Test runs go through them too. The MCP server exits
  when its stdin closes and tells the page (`shutdown`).
- Timing uses a monotonic clock (`performance.now()`); `Date` is for log timestamps only.
- Biome for format and lint (not Markdown), `tsc` for typechecking, `node --test` for tests.
  `just check` runs everything; `just play` bundles the server and starts Claude Code with this repo
  loaded as the plugin. Sessions go to `~/.kobayashi` unless `KOBAYASHI_HOME` is set.
- Releases (docs/adr/0009): users install from the `release` branch, which holds only built
  plugins. Bump `version` in `.claude-plugin/plugin.json`, merge to main, then `just release`
  (builds, checks with `claude plugin validate --profile directory`, commits to `release`).
  Pushing `release` is an external write. Challenge kits install per stack from the plan page into
  `~/.kobayashi/kits/<hash>/`, never without the user's click.
- Browser speech only: Web Speech API in, `speechSynthesis` out, push-to-talk on Space. English only;
  strings and speech locale live in one config.

## Working rules

- One milestone at a time (M0..M9 in KICKOFF.md). At the end of each: stop, summarise what works,
  wait for approval.
- Decisions in KICKOFF.md are closed. If one turns out wrong, say so and propose the change; never
  work around it silently.
- Small commits, Conventional Commits, one task per branch (`<type>/<slug>`); never commit to main.
- Tests for the round engine and the store from M1 on. Leave the repo passing `just check`.
- Ask before adding a dependency that KICKOFF.md does not already name.
- Nothing leaves the machine except what the host model and the browser speech service already
  send. No telemetry, no analytics, no remote fonts or CDNs at runtime.
- Integrity signals are reported, never enforced, and never change a verdict automatically.
- stdio MCP server: stdout is the protocol. Log to stderr or a file, never `console.log`.
- Light theme only; design tokens and fonts are in KICKOFF.md, screens on the design canvas (KICKOFF links it).
