# ADR 0004: Runnable challenges, executed on the user's machine

Date: 2026-12-08 · Status: accepted (user review after M5: Express only, React only, Python as M6's last step, problems written for the plan)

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

### Challenges are written for the plan, on fixed bases

A challenge has two halves:

- **A base per stack, written ahead and tested** (`kits/<stack>/`): the project skeleton
  (`package.json`, Vite and React setup, Express or FastAPI app shell), the test setup with
  helpers (mock API, starting the candidate's server on a free port), the pinned packages. This
  is most of the work and most of the risk, so it is never generated.
- **The problem, written by Claude for each coding round of the plan** (`challenge_save`):

```
rounds/<n>/challenge/
  challenge.json     title, statement, numbered requirements, stack, allowRun
  files/             the few starting files laid over the base
  tests/visible/     tests the candidate can run
  tests/hidden/      tests run only at the end, for the final review
  solution/          a reference solution
  mock/              optional: routes and data of a mock HTTP API (JSON)
```

Claude writes it from the round's focus and signals, the research ("Acme asks for a rate
limiter in its backend round") and what the user put in the briefing. It does so when the
plan is accepted, next to `prep_save`, so starting the round never waits for it. The page
shows each coding round as "problem ready" or "preparing", never the problem itself.

The server accepts a problem only if:

1. the reference solution passes every test;
2. the starting files fail the hidden tests (the problem is not already solved);
3. every test names the requirement it checks, so no test checks what the statement never
   asks for (the main way a generated test is unfair);
4. everything runs within the time limits.

Otherwise `challenge_save` returns the failures and Claude fixes them, at most twice; after
that the round falls back to a built-in example.

**Built-in examples** (`challenges/examples/`, one or two per stack, in the same shape) are
models the skill points Claude to, the fallback, and fixtures for the checks. Difficulty comes
from the plan (seniority, minutes, signals), not from fixed levels.

**Retries:** "retry with a new problem" has Claude write a new one, unlike those before, while
the page shows "preparing your problem"; "same questions" reuses the saved problem. A round
copies `files/` over the base into `rounds/<n>/workspace/`; the final workspace is the artifact.

**Risk to prove first:** whether Claude reliably writes a problem that passes the checks within
two fixes, especially React tests. M6 proves it on React before building the rest; if it does
not hold, the fallback becomes a larger hand-written library.

### Stacks in the first version

| Stack | Runs where | Tests |
| --- | --- | --- |
| `typescript` (logic, classes, types; JavaScript is valid TypeScript) | Local Node process; Run executes `src/main.ts` and shows its output | `node:test` and `node:assert` |
| `react` (TypeScript, Vite-style project; React only) | Preview: bundled by the kit, served to a sandboxed frame with no network; `fetch` answered by the mock API inside the frame | Testing Library on jsdom in a local Node process |
| `express` (TypeScript, Express 5) | Local Node process; Run executes `src/main.ts`, which starts the app and sends requests | `node:test`, calling the app over HTTP on a free local port; `startMock` for upstream services |
| `python` (FastAPI) | Local Python process from the kit's environment (`kits/python/.venv`); Run executes `src/main.py`, which calls the app with the test client | `pytest` with FastAPI's test client; each test builds a fresh app with `create_app()` |

Python needs a one-time setup: `just setup` (and `just install`) runs `uv sync --locked` in
`kits/python`, which downloads the pinned packages once. Where it never ran, `plan_save` refuses
a `python` round and tells Claude to plan it without a `stack`.

### Running safely enough on the user's own machine

The code is the candidate's own or comes from Claude or the built-in examples, and runs on their
own machine, but it still runs with limits:

- The React preview runs in a sandboxed frame: opaque origin, no network, no access to the page.
- Tests and scripts of every Node-based stack run through one shared runner (`kits/shared/`).
- Local processes run in the round's workspace with a stripped environment (no tokens, no
  `ANTHROPIC_*`), a time limit, an output limit, and the whole process tree killed afterwards.
- Node processes also run under Node's permission model (`--permission`, file reads limited
  to the workspace and the kit, writes to the workspace, no child processes). Node 24 has no
  network permission, so outbound network is not blocked; v2 containers fix that.
- Python has no equivalent: its processes run on a copy of the project with an empty
  environment, a time limit and the process group killed, but can read and write files the user
  can, and start processes (user's decision, 2026-12-08). A sandbox such as bubblewrap could
  close this on Linux; it is another dependency, left for later.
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

Changed during M6 (2026-12-08): tests of every stack run in a local Node process, not in the
browser, so the server can check a problem with no page open and grading runs the same way as
the candidate's own test runs.

## Consequences

- KICKOFF.md: the "Code execution" decision changes; a new milestone M6 "Runnable challenges"
  comes before Claude Desktop, which becomes M7; a "Later (v2)" list holds databases,
  containers, Linux rounds and other deferred work.
- M7 (Claude Desktop) must also ship the kits and work out where local processes run.
- New dependencies, each asked for when its step comes, with a licence check: a TypeScript
  transpiler and bundler for the browser (esbuild-wasm), Testing Library, an `expect`
  implementation, Express in the Node kit, and FastAPI, httpx and pytest in the Python kit (the test client
  needs no server, so no uvicorn).
- Writing the bases and four to eight good examples is the content work; problems themselves
  cost Claude one write per coding round (and per retry), at planning time.
- Install size grows with the kits; measure it in the milestone.
