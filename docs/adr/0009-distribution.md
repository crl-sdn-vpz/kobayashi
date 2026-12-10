# ADR 0009: Distribution: in the user's own AI tool, with the website as the front door

Date: 2026-12-10 · Status: accepted (user, after the playground integration review)

## Context

Kobayashi should become something people use on their own AI subscription, with no API key and
no cost per user for the author. The author's website (carlos-vara.com) should gain traffic from
it. Three ways to reach people were weighed after reading the site's repos (coven,
astral-frontend, sanctum-backend):

- The site cannot host the real app. Hosting needs a model, and Kobayashi makes no model calls.
  The site's backend allows only short requests with no background work or sockets. The site
  also blocks the microphone and any connection to localhost.
- Netlify's free plan shares 300 credits a month between both sites, at 20 credits per GB. When
  the credits run out, the whole site goes offline. One busy post about a 5 MB app could do that.
- Both of Kobayashi's building blocks are now shared standards. Skills (`SKILL.md`) are read by
  Codex, Gemini CLI, GitHub Copilot and others. MCP Apps are supported by Claude, ChatGPT,
  VS Code, Cursor and Goose. Claude's plugin directory takes plugin bundles from public GitHub
  repos, and Claude Code shows it as the `claude-plugins-official` marketplace.

## Options

1. **Hosted app with a model.** Pay per visitor, or ask for keys. This breaks the no-API-key
   decision and needs accounts and abuse limits.
2. **Connected mode.** The site serves the page, and the page talks to the visitor's local
   server. It is possible, but the remote page would hold the token to the visitor's local
   sessions. It needs a browser permission prompt, and Safari and code previews are uncertain.
   MCP Apps give a better way to put the page inside the user's tool.
3. **Distribution first.** Kobayashi is installed in the tools people already use and runs there
   on their subscription. The website is the front door: a browser-only demo, a preset library
   and install instructions. The site links out to Kobayashi and runs none of it.

## Decision

Option 3, in this order:

1. **Public release and directory listing.** The repo goes public, CLA Assistant is connected,
   and Kobayashi is listed in Claude's plugin directory. Each step needs the user's OK. The repo
   is also its own marketplace until the listing is live.
2. **Claude Desktop.** Kobayashi ships as a plugin with its local server, and the page runs as an
   MCP App where the microphone allows it. Desktop extension bundles (MCPB) are no longer
   accepted by the directory; plugins carry local servers now.
3. **One other host, as a spike** (docs/adr/0006). It runs a full session before anything says
   the host is supported.
4. **Website, in the site's repos, decided there.** These are separate pieces of work:
   - A browser-only demo with a scripted Kobi, on its own subdomain, hosted off Netlify.
   - A preset library with one prerendered page per preset.
   - An install page.
   - A playground card in route mode.

Connected mode (option 2) is deferred. Hosting a model (option 1) is rejected.

## Consequences

- KICKOFF: the hosts decision changes, and the milestones become M7 public release and directory,
  M8 Claude Desktop and M9 second-host spike.
- Installing from GitHub runs nothing at install time, so the bundles the plugin starts must be in
  the repo. Today `.gitignore` excludes `dist/`, and `plugin.json` points at
  `server/dist/kobayashi.mjs`. M7 must decide how to ship them: committed builds on a release
  branch, or a build on first run.
- Every new plugin version is reviewed by Anthropic, so releases need lead time.
- A long interview uses part of the user's plan limits. The README states a measured figure for a
  typical session.
- Links to carlos-vara.com from the README, the listing and the debrief screen are plain links
  and send nothing. The no-telemetry rule holds.
- Presets on the website use fictional companies only. A shared preset market needs review on the
  site's side before anything is published.
- The demo is a separate build of the same UI. Only `ui/src/connection.ts` is swapped, for a
  scripted engine that runs in the browser. The demo never claims to grade anyone.
