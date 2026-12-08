# Spike 3: Skill packaging

**Question.** How are a skill and an MCP server installed together in Claude Code?

**Answer: as one plugin.** Verified on Claude Code 2.1.339 with `spikes/skill-packaging/`:

- `claude plugin validate` passes.
- `claude -p --plugin-dir spikes/skill-packaging` found the skill, started the server automatically,
  and the model called the tool through the skill.

## Plugin layout (code.claude.com/docs/en/plugins/manifest-reference)

```
<plugin root>/
  .claude-plugin/plugin.json   only "name" is required (kebab-case); version, description optional
  skills/<skill>/SKILL.md      plus sibling files the skill links to (rounds/, rubrics.md, ...)
  .mcp.json                    stdio servers; or "mcpServers" inline in plugin.json
```
`.mcp.json` used in the spike:

```json
{
  "mcpServers": {
    "kobayashi": {
      "command": "node",
      "args": ["${CLAUDE_PLUGIN_ROOT}/src/server.ts"],
      "env": { "KOBAYASHI_DATA": "${CLAUDE_PLUGIN_DATA}" }
    }
  }
}
```

## Observed

- Skill name: `kobayashi-spike:interview` (`<plugin>:<skill dir>`).
- Tool name: `mcp__plugin_kobayashi-spike_kobayashi__whereami`, i.e.
  `mcp__plugin_<plugin>_<server>__<tool>`.
- The server's environment:
  - `cwd` is the user's project directory, **not** the plugin. Resolve plugin files from
    `CLAUDE_PLUGIN_ROOT` or `import.meta.url`.
  - `CLAUDE_PLUGIN_ROOT` is the plugin folder (the source folder with `--plugin-dir`).
  - `CLAUDE_PLUGIN_DATA` is `~/.claude/plugins/data/<id>/`.
  - `CLAUDE_PROJECT_DIR` is the user's project.
- `node` comes from the user's PATH (v24 here). The spike ran `.ts` directly; a shipped plugin
  should not depend on the user's Node version doing type stripping.

## Install steps

**Development (verified).** `claude --plugin-dir ./<plugin root>` loads the plugin in place for one
session; run `/reload-plugins` after edits.

**Personal install (documented, not run: it writes to user settings).**

1. `.claude-plugin/marketplace.json` with `name`, `owner`, and `plugins: [{ "name": "kobayashi",
   "source": "./<path>" }]`.
2. `claude plugin marketplace add <path or owner/repo>`.
3. `claude plugin install kobayashi@<marketplace> --scope user`.

Installed plugins are **copied into a cache**. Claude Code auto-installs dependencies only from a
`bun.lock` or npm lockfile, with `--ignore-scripts` and a 60-second limit; `pnpm-lock.yaml` is
skipped. Data in `CLAUDE_PLUGIN_DATA` is deleted on uninstall.

**Without a plugin.** Use a project `.mcp.json` plus `.claude/skills/<name>/`. This only works inside
one project, and interactive sessions prompt to approve the server. Rejected.

## Decision

- **Kobayashi ships as one Claude Code plugin**: skill and MCP server together.
- Dev loop from M1: `claude --plugin-dir <plugin root>`.
- **The server ships as one bundled JavaScript file with no runtime dependencies.** The cache copy
  will not run `pnpm install`, and bundled JS avoids depending on the user's Node doing type
  stripping. This needs a bundler, which is a new dependency; I'll ask for it when packaging work
  starts.
- **Session data stays in `~/.kobayashi/sessions/`** as KICKOFF says, not in `CLAUDE_PLUGIN_DATA`,
  because that is deleted on uninstall.
- **One layout adjustment to KICKOFF**: a plugin skill must live in `skills/<name>/`, so `skill/`
  becomes `skills/kobayashi/`, with the same files inside. The plugin manifest and `.mcp.json` sit at
  the plugin root. This changes paths only; the architecture holds.
