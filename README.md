# Kobayashi

**Practise the interview before the interview.**

Kobayashi is an interview simulator for engineers that runs inside Claude Code. Kobi, your
interviewer, runs a real loop with you: timed rounds, out loud, with a code editor that runs your
code and a whiteboard. Every round ends in **PASS** or **NOT YET**, with your own words as the
evidence and what to practise next.

![The home page: practise the interview before the interview](docs/images/home.jpg)

## What a session looks like

1. **Brief Kobi.** Paste a job post, pick a preset loop, or take a 15-minute warm-up. With a job
   post, Kobi researches the company and plans the rounds it is likely to run.
2. **Do the rounds.** Hold Space to answer; Kobi listens, follows up and keeps time. Coding rounds
   open an editor with a small project you can run and test (TypeScript, React, Express, Python
   with FastAPI). Design rounds open a whiteboard.
3. **Get the stamp.** Each round ends in PASS or NOT YET, with quotes from your answers, what a
   strong answer covers, and what to practise before the next round. Practise again with the same
   questions or new ones.

![A round's verdict: a PASS stamp, the evidence and what to practise](docs/images/verdict.jpg)

Preset loops are rounds someone designed ahead, with fixed main questions: Kobi asks them as
written and follows up freely. Three ship today, drafted by AI and checked by a person.

## Requirements

- [Claude Code](https://docs.claude.com/en/docs/claude-code), logged in with a claude.ai account.
  Kobayashi never uses an API key: it drops `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` and
  stops if Claude Code is not logged in.
- Node 24, [pnpm](https://pnpm.io), [just](https://just.systems) and, for Python rounds,
  [uv](https://docs.astral.sh/uv/).
- Chrome and a microphone: speech uses the browser's Web Speech API. English only for now.

Tested on Linux (Ubuntu 24.04 under WSL2). macOS should work; Windows outside WSL is untested.

## Install and run

```sh
git clone <this repository> kobayashi
cd kobayashi
just install      # packages, the Python kit, a build, and a `kobayashi` command in ~/.local/bin
kobayashi         # starts Claude Code in the background and opens the page
```

Ending the session in the page stops Claude and the command. To run it inside an interactive
Claude Code session instead, run `just play` and say "start a Kobayashi session".

## Privacy and cost

- **Your sessions stay on your machine**, as plain files in `~/.kobayashi` (set `KOBAYASHI_HOME`
  to move them). No telemetry, no analytics, no fonts or scripts from a CDN.
- **Claude sees what you say and write**, as in any Claude Code conversation: your brief, your
  answers and your code.
- **Speech recognition is the browser's.** In Chrome it sends your audio to Google to transcribe
  it; the page says so during rounds.
- **Claude uses tokens only when it has work to do**: your brief, a plan, an answer, the clock. It
  uses none while it waits for you. The page shows when Claude is working.
- Your code runs on your machine, never through the model: browser stacks in the page, backend
  stacks as limited local processes.

## Runs on Claude today, other models next

Kobayashi is a Claude Code plugin: a skill (the interviewer, in markdown) and a local MCP server
(sessions, timers, the page). The server makes no model calls, so other MCP hosts and local models
are possible; they are planned, not tried yet.

## How it is built

- `skills/kobayashi/`: the interviewer: conduct, round playbooks, rubrics, research, feedback.
- `server/`: the local MCP server (stdio to Claude, HTTP and WebSocket to the page). It owns
  sessions, timers, the event log and storage.
- `ui/`: the simulator page (React, Vite, Monaco, Excalidraw).
- `kits/` and `challenges/examples/`: the base projects coding problems are built on, and
  hand-written examples.
- `presets/`: preset loops, one folder each.
- `docs/adr/`: the decisions, and `KICKOFF.md`: scope and milestones.

`just check` runs formatting, lint, type checks, tests and the build.

## Contributing

Issues and preset ideas are welcome. Code, preset and docs contributions need a contributor
licence agreement, accepted once through CLA Assistant: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

Copyright (C) 2026 Carlos Vara

This program is free software: you can redistribute it and/or modify it under the terms of the GNU
Affero General Public License as published by the Free Software Foundation, version 3.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without
even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License along with this program.
If not, see <https://www.gnu.org/licenses/>. The full text is in [LICENSE](LICENSE).

The name Kobayashi and the logo are not covered by this licence. Third-party packages and fonts
keep their own licences.
