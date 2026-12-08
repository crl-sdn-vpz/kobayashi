# ADR 0002: No model turns while the user is idle

Date: 2026-12-08 · Status: accepted (user feedback after the first M2 run)

## Context

`listen` returned `still_waiting` every 90 seconds so that a call never ran past Claude Code's
2-minute auto-background threshold (spike 01). Each return woke the model for a turn. A user who
left the page open, or thought for a long time, paid for tokens while nothing happened. The user
asked that usage happen only for real requests, with no ghost spending, and that this be visible.

## Options

1. **Keep `still_waiting`, stop sooner.** Cheaper, but an idle session still costs turns.
2. **Wait with no limit.** `listen` returns only on a user action or a round timer event. In an
   interactive session, Claude Code moves the call to the background after 2 minutes; the model's
   turn ends, and Claude Code resumes it when the call returns (spike 01, run e6).

## Decision

Option 2.

- `listen` has no idle timeout. Between rounds it returns only page actions; during a round,
  answers, `no_start`, `ended_by_user` and `time_up`.
- While it waits it sends an MCP progress notification every 5 minutes, which keeps the call
  clear of Claude Code's 30-minute idle timeout for stdio tools. Progress reaches the host, not
  the model, so it costs no tokens.
- The page can end the session (`session_ended`): the model stops and makes no more calls.
- The page shows whether Claude is working or idle (and using no tokens), and how many turns the
  server has handed to Claude. The server cannot see tokens; the page points to `/usage` in Claude
  Code for exact cost.

## Consequences

- No check-ins after long silence in relaxed pace: silence is free and the candidate may think.
- In realistic pace, the page sends `no_start` when no answer starts within 5 seconds of a
  question, so the interviewer can react as a real one would.
- The model depends on Claude Code resuming it after a backgrounded call. Verified live on
  2026-12-08 (see the M2 follow-up report); if a future Claude Code stops doing so, the fallback
  is option 1.
