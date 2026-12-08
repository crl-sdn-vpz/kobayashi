# Writing a runnable coding problem

A coding round planned with a `stack` gets a problem whose code runs, written by you for this
plan and saved with `challenge_save` once the plan is accepted. The server runs it before
accepting it. Read the example for the round's stack first (paths from this skill's folder;
each has `challenge.json`, `files/`, `tests/`, `solution/` and maybe `mock/api.json`):

| Stack | What it is for | Example |
| --- | --- | --- |
| `react` | A UI: components, data fetching, forms, state | `../../challenges/examples/react-paginated-users/` |
| `typescript` | Logic without a UI: functions, classes, data structures, types (also for JavaScript roles: plain JavaScript is valid TypeScript) | `../../challenges/examples/typescript-rate-limiter/` |
| `express` | A Node backend: HTTP endpoints, validation, errors, calling other services | `../../challenges/examples/express-bookmarks/` |
| `python` | A Python backend with FastAPI: endpoints, validation (Pydantic), errors | `../../challenges/examples/python-link-shortener/` |

## Choosing the problem

- Fit the round: its focus and signals, the seniority, the minutes. A 45-minute mid-level round
  is one component or module with 4–6 requirements that a prepared candidate finishes in about
  30 minutes. Never more than 6 requirements: senior rounds go deeper on the same size (races,
  cancellation, errors), not wider. Anything more is the spoken part 2, revealed in the round.
- Fit the company: if the research or the briefing names what they ask ("a data table with
  sorting", "an autocomplete"), use it. Give it their product's flavour (their domain's nouns),
  never their confidential material.
- Retries: never reuse a title in `avoid.problems` or one from an earlier `challenge_save`.

## The parts

- `title`, `statement` (as the interviewer would say it, with the API's shape if there is one)
  and `requirements`: 1–10 short, testable sentences, numbered R1, R2, … in order. State exact
  texts the tests look for ("Show \"Loading…\""), roles ("a button named Retry") and API paths.
- `files`: the starting files, laid over the base project. Give a skeleton: types, the empty
  shell, maybe a helper's signature. It must build. Never give away the solution.
  - `react`: `src/main.tsx` (yours to leave alone) renders the default export of `src/App.tsx`.
  - `typescript`: put the code under test in its own file (`src/rate-limiter.ts`) with the
    signatures the tests import. `src/main.ts` is the candidate's scratch file, run by the Run
    button: you may give it a short usage example that prints something.
  - `express`: `src/app.ts` exports `app` (an Express 5 app with `express.json()`), never
    listening by itself; data lives in memory. Give `src/main.ts` too: it starts the app on port
    0, sends a request or two with `fetch` and prints the answers (see the example).
  - `python`: `src/app.py` defines `create_app() -> FastAPI`, which builds a new app with its own
    in-memory state each time (state lives inside the function, never at module level). Give
    `src/main.py` too: it calls the app with `TestClient(create_app())` and prints the answers.
    Packages: the standard library, FastAPI (with Pydantic and Starlette), httpx and pytest.
- `solution`: files laid over the starting files that pass every test. Write it as a strong
  candidate would, simply.
- `mock` (`react` only): the HTTP API that `fetch` reaches in tests and the preview: `{ "routes": [{ "method", "path",
  "query", "status", "body", "delayMs" }] }`. Paths may have `:params`; `query` only matches
  requests with those values; a small `delayMs` (20) lets tests see loading states. Unmatched
  requests get a 404.
- `visibleTests`: 1–2 tests the candidate can run; the basics of R1.
- `hiddenTests`: every requirement has at least one; these decide nothing alone but are the
  evidence of the final review.

## Tests

Each test file is TypeScript run by Node's test runner; in `react`, on a browser DOM (jsdom):

```tsx
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import assert from "node:assert/strict";
import { test } from "node:test";
import { mockRequests, setMockRoutes } from "kobayashi/test";
import App from "../../src/App";

test("R2: shows Loading… until the page arrives", async () => {
  render(<App />);
  assert.ok(screen.getByText("Loading…"));
  await screen.findByText("User 1");
});
```

- Every test's name starts with the requirement it checks: `"R2: "`. Tests are `test(...)` at
  the top level of the file (no `describe`).
- Import the candidate's code from `../../src/...` (tests live in `tests/visible/` and
  `tests/hidden/`).
- `python` is the exception to both: test files are `test_<name>.py`, tests are top-level
  functions named `test_r2_<what_it_checks>` (shown as "R2: what it checks"), and they import
  `from src.app import create_app`. Build a client per test (a `client` fixture returning
  `TestClient(create_app())`); `pytest.mark.parametrize` is fine. FastAPI answers invalid bodies
  with 422 by itself: say so in the requirement when a test expects it. For code that calls
  another service, `create_app` takes it as a parameter (a function or an `httpx.Client`; tests
  pass one built on `httpx.MockTransport`).
- `typescript` tests import from `node:test` and `node:assert/strict` only, and call the code
  directly. Pass time in as a parameter (`allow(client, now)`) rather than reading the clock, so
  tests are exact; avoid real timers.
- `express` tests start the app with `listen(app)` from `kobayashi/test` (`{ url, close }`; close
  it in `after`) and call it with `fetch`. For code that calls another service, `startMock(routes)`
  starts a local upstream with the same route shape as `mock` (`{ url, requests, setRoutes,
  close }`); the problem then says how the app learns the upstream's URL (e.g. a
  `createApp({ upstreamUrl })` factory instead of a plain `app`). Tests in one file share the
  app's in-memory state and run in order: write them so each builds on the last, or create a
  fresh app per test with a factory.
- `react` tests may also use `@testing-library/react`, `@testing-library/user-event` and
  `kobayashi/test`: `mockRequests()` (requests made in this test: `method`,
  `path`, `query`, parsed `body`) and `setMockRoutes(routes)` (other answers for this test only,
  e.g. a 500). Nothing else: no jest-dom matchers, no `vi`/`jest`.
- Test behaviour the requirements state, through what the user sees: roles, names, visible
  text. Never test class names, internal state or markup the statement does not ask for. Use
  `findBy…` for anything that appears after a request.
- Keep each test fast and independent: every test starts with the mock routes from `mock`.

## When the server refuses it

`challenge_save` returns `failures`: each says what to fix ("the solution fails test "R3: …":
<error>", "requirement R4 has no hidden test"). Fix exactly those and call it again with the whole
problem. A failing solution usually means the test is wrong, not the solution: check the test
against the requirement first. After 3 failed attempts the server saves a built-in example for
the round; say nothing about it to the user.
