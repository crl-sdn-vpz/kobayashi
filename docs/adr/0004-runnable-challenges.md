# ADR 0004: Runnable challenges, executed on the user's machine

Date: 2026-12-08 · Status: proposed (user review after M5)

## Context

KICKOFF.md closed "Code execution: none in v1". Testing M3 with a small JavaScript class and two
TypeScript types showed that this limits coding rounds to toy problems. Real loops ask for
frontend work (a React component against an API), backend work (an HTTP service that calls
another one) and multi-file projects, and most coding interview tools let the candidate run code.

Two constraints stay closed:

- The model never runs inside Kobayashi and makes no extra calls. Running code must not cost
  tokens, and must not go through the model's own tools (Bash).
- Nothing leaves the machine at runtime: no hosted bundlers or CDNs.

## Options

1. **Keep no execution.** Cheapest; rounds stay limited to reading and tracing aloud.
2. **Hosted sandboxes** (WebContainers, Sandpack's bundler, a cloud runner). They load from or
   run on third-party servers, and WebContainers needs a commercial licence for a product.
   Rejected.
3. **Execution through the model** (Claude runs the code with its shell). Costs tokens on every
   run and needs shell permissions in app mode. Rejected.
4. **Execution on the user's machine, by Kobayashi**: frontend code in the browser, backend code
   as local processes, from prepared starter kits that need no download.
5. **Local containers** (Docker or Podman). Any stack, strong isolation, but requires Docker and
   image downloads. Deferred to v2 with databases and Linux rounds.

## Decision

Option 4, for frontend and backend in the most used stacks. Databases, containers and Linux
command-line rounds move to v2.

### Challenges are folders

```
challenges/<id>/
  challenge.json     title, statement, requirements, stack, minutes, level, tags
  files/             the starting project the candidate edits (several files, folders)
  tests/visible/     tests the candidate can run during the round
  tests/hidden/      tests run only at the end, for the final review
  solution/          a reference solution; hidden tests must pass on it
  mock/              optional: the routes of a mock HTTP API (JSON)
```

- A library of challenges ships with Kobayashi. Claude picks one that fits the plan and may adapt
  the statement to the company; "retry with a new problem" picks one not yet used.
- Claude may also write a challenge in the same shape. The server accepts it only if its own
  solution passes its own tests, so a broken generated test cannot fail a candidate.
- A round copies the challenge's `files/` into `rounds/<n>/workspace/`; the final workspace is
  the round's artifact.

### Stacks in the first version

| Stack | Runs where | Tests |
| --- | --- | --- |
| `typescript` / `javascript` (logic, classes, types) | Browser worker; TypeScript transpiled in the page | Small `describe`/`it`/`expect` harness in the worker |
| `react` (TypeScript, Vite-style project) | Browser: bundled in the page, rendered in a sandboxed preview frame; `fetch` to the mock API answered inside the frame | Testing Library in the preview frame |
| `node` (TypeScript, Express or plain `node:http`) | Local Node process (Node 24 runs `.ts` directly) | `node --test`, calling the candidate's server over HTTP on a free local port |
| `python` (FastAPI) | Local Python process from a Kobayashi-managed environment | `pytest` with FastAPI's test client |

Python needs a one-time setup (an environment with pinned packages, which downloads them once);
it is the second step of the milestone and is skipped, with the round marked "needs Python
setup", until the user agrees to it.

### Running safely enough on the user's own machine

The code is the candidate's own or comes from the library or from Claude, and runs on their
own machine, but it still runs with limits:

- Browser stacks run in a worker or a sandboxed frame (no same-origin access to the page).
- Local processes run in the round's workspace with a stripped environment (no tokens, no
  `ANTHROPIC_*`), a time limit, an output limit, and the whole process tree killed afterwards.
- Node processes also run under Node's permission model (`--permission`, file reads limited
  to the workspace and the kit, writes to the workspace, no child processes). Node 24 has no
  network permission, so outbound network is not blocked; v2 containers fix that.
- Dependencies come from prepared kits installed with Kobayashi (React, Testing Library,
  Express, FastAPI and so on, at pinned versions), never from `npm install` or `pip install`
  during a round.

### What the candidate and the interviewer see

- The editor gains a file tree and tabs. Checkpoints still select lines, now in one file, and
  carry the diff of every changed file.
- **Run** (backend: start the server and show its output; frontend: refresh the preview) and
  **Test** (visible tests) buttons, and an output panel. Not a free shell.
- Runs and test results never wake the model. Like integrity notes, they reach Claude with the
  next `listen` result (a summary: "tests 4/6 passing; failing: handles an empty cart").
- At the end the server runs the hidden tests and `round_end` gets their results. Test results
  are evidence the rubric may cite; they never decide a verdict by themselves.
- A plan's coding round says whether running code is allowed (from the company's real process
  when research shows it). When it is not, the round works as today.
- The integrity report counts runs and test runs, as facts.

## Consequences

- KICKOFF.md: the "Code execution" decision changes; a new milestone M6 "Runnable challenges"
  comes before Claude Desktop, which becomes M7; a "Later (v2)" list holds databases,
  containers, Linux rounds and other deferred work.
- M7 (Claude Desktop) must also ship the kits and work out where local processes run.
- New dependencies, each asked for when its step comes, with a licence check: a TypeScript
  transpiler and bundler for the browser (esbuild-wasm), Testing Library, an `expect`
  implementation, Express in the Node kit, and FastAPI, uvicorn and pytest in the Python kit.
- Writing good challenges is content work: the first library needs about two to three
  challenges per stack and level.
- Install size grows with the kits; measure it in the milestone.
