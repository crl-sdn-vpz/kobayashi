# ADR 0001: The simulator page drives the flow

Date: 2026-12-08 · Status: accepted (user decision, M2)

## Context

The mockups put the briefing form, plan acceptance and "Start round" in the browser page. The
model that researches, plans and interviews runs in the user's Claude Code session, and the page
cannot call it. M1 ran everything in the chat.

## Options

1. **Browser-driven.** The page sends the user's actions to the local server. The model waits for
   them on `listen`, the same blocking tool it already uses for answers, and reacts.
2. **Chat-driven, page mirrors.** Intake and plan approval stay in the chat. The page shows the
   session read-only and opens at `round_start` for the voice round.

## Decision

Option 1. It matches the mockups and keeps the user in one place for the whole session.

## Consequences

- One tool beyond KICKOFF's list: `ui_open`, which opens the page on a view.
- `listen` returns page actions between rounds: `briefing_submitted`, `session_opened`,
  `plan_accepted`, `plan_change_requested`, `round_start_requested`.
- The page creates the session from the form; `session_create` remains for text mode.
- Plans have a status: the model saves `proposed`, and the user accepts it in the page.
- While the user is in the page, the model sits in `listen`, returning `still_waiting` every 90 s.
  Between rounds, the skill stops after about 15 minutes of that and asks the user to come back.
- Text mode (everything in the chat) stays for users who ask for it.
