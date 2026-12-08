# ADR 0003: A launcher runs Kobayashi as an app

Date: 2026-12-08 · Status: accepted (user feedback after the second M2 run)

## Context

Starting Kobayashi meant opening Claude Code and typing "start a Kobayashi session"; ending it in
the page left Claude Code open. The user wanted one command that starts everything, and ending the
session to stop everything, unless they chose to work in an interactive Claude Code session.

## Options

1. **Launcher over headless Claude Code.** `bin/kobayashi.mjs` runs `claude -p` with the plugin,
   a fixed prompt and an allow-list of tools, and prints Claude's status lines.
2. **A standalone app that calls a model API.** Breaks a closed decision (KICKOFF: no API key, no
   model calls inside Kobayashi).

## Decision

Option 1.

- The launcher picks the page's port and token (`KOBAYASHI_UI_PORT`, `KOBAYASHI_UI_TOKEN`) so it
  can print the URL, and sets `KOBAYASHI_APP=1`. Claude Code passes the environment to the plugin's
  MCP server.
- Allowed tools: the plugin's MCP tools, Skill, Read, WebSearch, WebFetch, ToolSearch. Anything
  else is denied in headless mode.
- The skill's "app mode" section: never ask in the chat, never end the turn before
  `session_ended`. In `-p` mode Claude Code does not move long calls to the background, so
  `listen` simply blocks (spike 01, run e2) and an idle session still costs nothing.
- When the session ends, Claude's run finishes, Claude Code exits, the MCP server's stdin closes,
  and the server tells the page (`shutdown`) and exits. Ctrl+C in the terminal does the same.
- `just play` stays for interactive use; there, ending the session leaves Claude Code running.
- In app mode the MCP server serves and opens the page as soon as Claude Code starts it (about
  2 seconds), before Claude itself is ready; the page says "Claude is starting" and accepts the
  briefing, which waits in the inbox. The browser is opened at most once a minute, so the early
  open and Claude's `ui_open` never stack tabs. The launcher prints the link only once the page
  answers, and shows a spinner until Claude's first status line.
- Kobayashi always runs on the user's claude.ai login, never on an API key. An exported
  `ANTHROPIC_API_KEY` (or `ANTHROPIC_AUTH_TOKEN`) would make Claude Code bill the API instead, so
  the launcher and `just play` drop both before starting `claude`, and `bin/claude-login.mjs`
  checks `claude auth status` first: if Claude Code is not logged in to claude.ai, the command
  stops and says to run `claude` and `/login`. It never falls back to the API.
- `just install` links the launcher as `kobayashi` in ~/.local/bin. Packaging for other people
  (npm package or plugin marketplace) is future work; the launcher only needs Node and `claude`.

## Consequences

- Headless runs print only Claude's text; the terminal cannot answer questions, so the skill must
  never ask any in app mode.
- The launcher needs `just build` first and `claude` on the PATH; it says so if either is missing.
