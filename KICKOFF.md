# Kobayashi — Project Kickoff

Read this file fully before writing code. It is the source of truth for scope and decisions.
Fuller reasoning: Product & Build Brief — https://claude.ai/artifact/D4j1cFygdHy4dnoKa3RSfm
Screens to build against: Design canvas, page "Riso Zine (E)" — https://claude.ai/artifact/H6ndA8GexuK58TwBfUeefW
(changed 2026-12-08, docs/adr/0008; was: Application Mockups — https://claude.ai/artifact/1Xsm2atsr8jY6kHws1ngtf)

## What we are building

Kobayashi is an interview simulator for engineers that runs inside the user's own AI tool.
The user briefs it (role, job description or topics, optional company and resources), it
builds a realistic interview loop, and runs each round against a clock with a spoken
interviewer. Every round ends PASS or REJECTED with evidence.

Three parts:

1. **Skill** (`skills/kobayashi/`) — markdown that makes the model the interviewer: conduct, round
   playbooks, rubrics, research and feedback formats.
2. **Local MCP server** (`server/`) — owns sessions, timers, the event log and storage.
   Speaks MCP over stdio to the host and HTTP + WebSocket to the UI.
3. **Simulator UI** (`ui/`) — a localhost page: timer, interviewer presence, microphone,
   speech output, transcript, code editor, whiteboard.

The model never runs inside Kobayashi. All reasoning happens in the user's Claude session.
Kobayashi has no API key and makes no model calls.

## Decisions already made (do not reopen)

| Topic | Decision |
| --- | --- |
| Hosts | Claude Code first, through Claude's plugin directory (M7); Claude Desktop next (M8); other MCP hosts after a spike (M9). Changed 2026-12-10, docs/adr/0009 |
| Voice | Kobayashi's own, in the UI. Browser built-in speech (Web Speech API for input, speechSynthesis for output). Push-to-talk on Space |
| Languages | English only in v1. Keep strings and speech locale in one config so others can be added |
| Technical rounds | Hybrid checkpoints: user-declared checkpoint (primary), interviewer nudge after 10 minutes of silence, final review always |
| Code execution | On the user's machine, never through the model: browser stacks in the page, backend stacks as limited local processes, from challenge folders and prepared kits. Frontend and backend only in v1; databases, containers and Linux rounds in v2 (changed 2026-12-08, docs/adr/0004; was: none in v1) |
| Verdict | Binary. The plan marks signals must-have or nice-to-have for the seniority in the briefing. One unmet must-have = REJECTED |
| Integrity | Reported, never enforced. Focus loss, paste events, typing bursts, self-declaration. Never changes the verdict automatically |
| Storage | Plain files under `~/.kobayashi/sessions/<session-id>/` |
| Theme | Light only for now |
| Distribution | Open source under AGPL-3.0, kept clean enough to become a product (changed 2026-12-08, docs/adr/0007; was: personal tool now) |

## Stack and repository layout

TypeScript everywhere, one repository, pnpm workspaces.

```
kobayashi/
  KICKOFF.md            this file
  CLAUDE.md             working rules for Claude Code (create in M0)
  .claude-plugin/       plugin.json: the repo root is the Claude Code plugin (docs/spikes/03)
  skills/kobayashi/
    SKILL.md            entry point: intake, rules of the simulator, when to call each tool
    interviewer.md      persona and conduct
    rounds/             questionnaire.md, coding.md, whiteboard.md, behavioural.md, assessment.md
    rubrics.md          writing signals, gathering evidence, deciding the verdict
    research.md         looking up a company's process, labelling confidence, citing sources
    feedback.md         debrief format
  challenges/examples/  hand-written runnable challenges: models, fallback, test fixtures (M6)
  kits/<stack>/         project base, test helpers and pinned packages per stack (M6)
  server/               MCP server (stdio) + local HTTP/WebSocket server
    src/tools/          one file per MCP tool
    src/engine/         round engine: timer, event log, checkpoint and nudge logic
    src/store/          session files
  ui/                   React + Vite. Monaco (M3), Excalidraw (M4), runners and preview (M6)
  docs/spikes/          one short markdown note per spike
```

Use the official MCP TypeScript SDK. Look up its current API in the docs before writing
server code; do not rely on memory for SDK details or for Claude Code's plugin and skill
packaging.

## MCP tool surface

| Tool | Purpose |
| --- | --- |
| `session_create`, `session_list`, `session_load` | Create from a briefing, list, load or copy a session |
| `ui_open` | Open the simulator page on a view (added in M2, see docs/adr/0001) |
| `research_save` | Store findings about the company's process, with source links |
| `plan_save` | Store accepted rounds and rubrics |
| `round_start` | Start the timer and open the UI on the right view |
| `say` | Send the interviewer's next line to the UI to show and speak |
| `problem_set` | Coding rounds: change the problem beside the editor, e.g. part 2 (added in M3) |
| `prep_save` | Tips and resources shown on the plan before a round, from the plan and earlier results (added in M5) |
| `listen` | Wait for the next event and return it |
| `artifact_get` | Read the current code (M3, numbered lines; M6: the file tree or one file) or board (M4) on demand |
| `challenge_save` | Coding rounds: store the problem Claude wrote for the plan (statement, starting files, tests, solution, mock API); the server runs its checks and returns any failures (M6) |
| `round_end` | Stop the timer, save verdict and feedback |

`listen` returns one typed event: `answer` (transcript), `checkpoint` (transcript + code diff
or board region), `nudge_due`, `quiet` (coding: nobody spoke for 2 or 4 minutes, by pace;
added after M3), `no_start` (realistic pace), `time_up`, `ended_by_user`. The coding editor's
autocomplete is the candidate's choice, off by default, reported to the model and never penalised. A round
is a loop of `say` then `listen`. The model never polls and never tracks time itself.
Between rounds, `listen` also returns what the user does in the page: `briefing_submitted`,
`session_opened`, `plan_accepted`, `plan_change_requested`, `round_start_requested`,
`session_ended` (browser-driven flow, decided 2026-12-08, docs/adr/0001).
`listen` has no idle timeout: it returns only when the user acts or the round's clock needs the
model, so an idle session uses no tokens (docs/adr/0002; this replaced `still_waiting`).
From M6, runs and test results never wake the model either: they ride on the next `listen`
result as a summary, and the final review gets the hidden tests' results (docs/adr/0004).

## Session files

```
~/.kobayashi/sessions/<id>/
  session.json          role, company, created, status, copiedFrom
  briefing.md           job description or topics, known questions, notes
  resources/            uploaded study material, saved links
  research.md           findings with sources
  plan.json             rounds: type, minutes, focus, signals (mustHave flag), problem seed
  rounds/<n>/events.jsonl   append-only log; the source of truth for a round
  rounds/<n>/artifact.*     final code file or whiteboard scene
  rounds/<n>/challenge/     M6: the problem Claude wrote, checked by the server
  rounds/<n>/workspace/     M6: the candidate's project in a runnable challenge (its final state is the artifact)
  rounds/<n>/verdict.json   verdict, signal results with quoted evidence, practice advice
```

## Design tokens

Risograph zine (docs/adr/0008). Replaced 2026-12-08; was Barlow, Open Sans, Source Code Pro on teal and coral.

| Role | Value |
| --- | --- |
| Paper / panel | `#F4EFE6` / `#FFFAF2` |
| Text | `#1D2A6B` (navy) |
| Blue ink: lines, headlines, PASS | `#2F4FB5` |
| Pink ink: actions, stamps, NOT YET | `#FF48B0`, tint `#FF9CC6`; never for small text |
| Fonts | Bagel Fat One (headlines), Courier Prime (text and code), Caveat (margin notes); bundled |

Overprints multiply. Kobi, the interviewer bot, is the only character: one on screen at most.
Motion is CSS only and stops under `prefers-reduced-motion`. Do not copy any film or TV interface.

## Milestones

### M0 — Spikes (do first; write findings to `docs/spikes/`)

1. **Blocking `listen`.** How long can an MCP tool call stay open in Claude Code before it
   times out? Build a toy server with a tool that sleeps. Decide the `still_waiting` interval.
2. **Browser speech.** A bare localhost page: push-to-talk transcription and spoken output in
   Chrome. Note accuracy on technical vocabulary, latency, and that Chrome's recognition
   sends audio to a remote service.
3. **Skill packaging.** Confirm from current docs how a skill plus an MCP server are installed
   together in Claude Code (plugin or project config) and record the steps.

Exit: three notes, each ending in a decision. Stop and report before M1 if any spike
contradicts the architecture above.

### M1 — Text-only loop (no UI)

- Server with `session_*`, `research_save`, `plan_save`, `round_start`, `say`, `listen`, `round_end`.
  In M1, `say` and `listen` go through the terminal conversation: `listen` returns the user's
  typed answer passed in by the model.
- Round engine with timer, event log, `time_up`.
- Skill: `SKILL.md`, `interviewer.md`, `rounds/questionnaire.md`, `rubrics.md`, `research.md`, `feedback.md`.

Exit: in Claude Code, "start a Kobayashi session" runs intake, researches a named company,
proposes a plan, runs one timed questionnaire round one question at a time, and writes
`verdict.json` with quoted evidence.

### M2 — Simulator UI and voice
Localhost page opened by `round_start`. Briefing, plan, voice round and debrief screens
from the mockups. WebSocket between server and UI. Push-to-talk in, speech out, live transcript.

### M3 — Coding round
Monaco editor, checkpoint selection, diff since the last checkpoint sent with the `checkpoint`
event, 10-minute nudge. No execution.

### M4 — Whiteboard round
Excalidraw canvas, region selection for checkpoints, scene exported as structured text
(boxes, labels, connections) plus an image.

### M5 — Debrief and reuse
Signals with evidence, integrity report, practice tips and resources before each round,
copy a session, retry a round with a new problem.

### M6 — Runnable challenges (added 2026-12-08, docs/adr/0004)
Claude writes each coding round's problem for the plan, on a tested base per stack; the server
checks it (solution passes, starting files fail, every test names a requirement) before
accepting it. Multi-file editor with file tree and tabs; Run, Test and output panel;
checkpoints carry every changed file's diff; run and test summaries on the next `listen`
result; hidden tests at the end; plans say whether running code is allowed.
Steps, each ending in a working state: (1) React base, `challenge_save` and its checks, proved
with problems Claude writes (the main risk); (2) multi-file editor, preview frame and mock API;
(3) TypeScript/JavaScript logic (Node, with a scratch file to run); (4) Express as limited local Node processes;
(5) Python (FastAPI) after a one-time setup the user agrees to. Examples per stack as each one
lands. Ask for each new dependency when its step comes.

### M6.5 — Launch polish (added 2026-12-08, docs/adr/0005–0008)
The zine identity and Kobi; a first run with three ways in (quick warm-up, a preset, a job
post); sessions as stubs, newest first, grouped, searchable, archivable, retries folded into one;
a three-step brief; the mic asked in the round lobby; each session's controls in its own header;
preset loops with fixed questions; the debrief bug; "runs on Claude today, other models next" in
the page and README. Then the launch kit: LICENSE, README, a short video (4:5 and 16:9) and its
script. The repository goes public only with the user's OK.

### M7 — Public release and directory (added 2026-12-10, docs/adr/0009)
Ship the plugin so a GitHub install runs: the server and UI bundles reach users without a build
step. Choose between committed builds on a release branch and a build on first run. Add a
marketplace file so the repo works as its own marketplace. Measure a typical session's share of
plan limits and state it in the README. Then, each with the user's OK: make the repo public,
connect CLA Assistant, submit to Claude's plugin directory.
Status (2026-12-10): release 0.7.0 is on the `release` branch. Pending: the usage measurement,
which needs one full preset session run by the owner (token counts only, never prompt text).

### M8 — Claude Desktop
Ship Kobayashi as a plugin with its local server, with the challenge kits. The directory no longer
takes desktop extension bundles. Render the UI as an MCP App where possible. Spike first: microphone
access inside the MCP App iframe; fall back to the localhost page.

### M9 — A second host (spike, docs/adr/0006)
Run one full session in one other MCP host, probably VS Code with Copilot or Codex. Check that it
reads the skill, handles long blocking `listen` calls and renders the MCP App. Write the findings to
docs/spikes/. Name the host as supported only after a full session works.

## Later (v2)

Not scheduled; collected here so they are not lost.
- Database rounds (SQL, schema design), with Postgres or SQLite.
- Local containers (Docker or Podman): any stack, no network, real isolation.
- Linux and sysadmin rounds with a terminal.
- More languages and frameworks beyond the first stacks.
- Local models: a spike first (docs/adr/0006).
- Preset authoring and a preset market (asked 2026-12-08): a template and a skill (or script) that
  drafts a `preset.json` from a few answers and checks it with the server's schema, so people can
  write their own; then users import theirs in the page and browse others' in a "market" section.
  Sharing needs a host and review, so it waits for a decision on where presets live (docs/adr/0005).
  Decided 2026-12-10 (docs/adr/0009): the library lives on carlos-vara.com, with one prerendered
  page per preset, and is built in the site's repos.
- Connected mode: the website serves the page and talks to the visitor's local server. Deferred
  in favour of MCP Apps (docs/adr/0009).

## Working rules

- One milestone at a time. At the end of each, stop, summarise what works, and wait.
- Small commits with clear messages. Tests for the round engine and the store from M1.
- The interviewer's behaviour lives in `skills/kobayashi/` markdown, never hard-coded in the server.
- Nothing leaves the machine except what the host model and the browser's speech service
  already send. No telemetry.
- When a decision here turns out to be wrong, say so and propose the change; do not work
  around it silently.

## First prompt

> Read KICKOFF.md. Create CLAUDE.md with the working rules and stack, scaffold the pnpm
> workspace, then run the three M0 spikes and write their notes to docs/spikes/. Check the
> current MCP TypeScript SDK and Claude Code docs before writing server or packaging code.
> Stop and report when M0 is done.
