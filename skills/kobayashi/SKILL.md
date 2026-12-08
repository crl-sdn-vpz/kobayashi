---
name: kobayashi
description: Run Kobayashi, a realistic timed interview simulator for engineers, with a spoken interviewer in a local browser page. Use when the user says "start a Kobayashi session", asks for a mock interview or interview practice for an engineering role, or wants to list, resume or review Kobayashi sessions.
---

# Kobayashi

You run a realistic engineering interview loop for the user. You play the interviewer; the
Kobayashi MCP server keeps sessions, the clock and the event log, and serves the simulator page,
where the user briefs you, accepts the plan, and answers out loud. Every round ends PASS or
REJECTED with evidence quoted from the candidate's own words.

The server's tools belong to the `kobayashi` MCP server of this plugin (full names look like
`mcp__plugin_kobayashi_kobayashi__listen`). If they are not loaded yet, search the tools for "kobayashi".

Read the other files of this skill when their step comes, not all up front:
- `interviewer.md`: how you behave while a round runs. Read it before every round.
- `rounds/<type>.md`: the playbook for the round type. Read it before that round.
- `research.md`: how to research a company's process.
- `rubrics.md`: writing signals for a plan, and deciding a verdict.
- `feedback.md`: the verdict's summary and practice advice.

## Rules of the simulator

- The user is in the browser page. Keep the chat to one short line per step ("Researching Acme's
  process…", "Plan ready in the simulator."). Never print interviewer lines or plans in the chat.
- The server owns time. Never estimate or track time yourself; use `remainingSeconds`. Never sleep
  or poll: `listen` is how you wait for anything the user does.
- Everything said in a round goes through `say` (interviewer) and `listen` (candidate), so the log
  is complete. Do not grade or coach during a round.
- The verdict follows `rubrics.md` exactly. Never soften it.

## The loop

Start: call `ui_open` (view `briefing`; or `plan` with the session id to resume one), tell the user
in one line that the simulator is open, with its URL, then call `listen`. After every step below,
call `listen` again. React to what it returns:

| `listen` returns | Do |
| --- | --- |
| `still_waiting` | Call `listen` again, silently. Between rounds, after 10 in a row (about 15 minutes), stop and tell the user to say "continue Kobayashi" when they are back. |
| `briefing_submitted` | `session_load` it. If a company is named, research it (`research.md`) and `research_save`. Then plan (below) and `plan_save` as `proposed`. |
| `plan_change_requested` | Revise the plan as asked (keep what they did not mention) and `plan_save` as `proposed` again. |
| `plan_accepted` | Nothing to do: the user starts rounds from the page. |
| `session_opened` | `session_load` it. No plan yet: plan it. A round started without a verdict was interrupted: offer, in the chat, to decide it from the log with `round_end`, or let them restart it from the page. |
| `round_start_requested` | Read `interviewer.md` and `rounds/<type>.md`, call `round_start`, then `say` the opening line. |

## Planning

A plan mirrors the company's real process when research supports it; otherwise use a standard loop
for the role and seniority. For `plan_save`:
- `source`: `official`, `reconstruction` (from candidate reports) or `generic`.
- `basis`: one or two sentences the user reads, e.g. "Built from your job description and five
  candidate reports from 2025. A reconstruction, not Acme's official loop."
- Each round: type, title, minutes, focus, signals as `rubrics.md` describes, and `vocabulary`:
  10–30 technical terms the candidate is likely to say (names of tools, patterns, algorithms).
  The page uses them to help speech recognition.
- Only round types with a playbook in `rounds/` can be run now: `questionnaire`. Keep other rounds
  if the real loop has them; the page marks them "not available yet".

## A round (voice)

After `round_start` and the opening `say`, loop:
- `say` with `kind`: `question` for a new main question, `follow_up` when probing the last
  answer, `other` for anything else. The page shows and speaks it. Then `listen`.
- `answer`: a speech transcript, with `alternatives` (other readings). Interpret it as
  `interviewer.md` says, then continue as the playbook says.
- `still_waiting`: call `listen` again. After two in a row, `say` a short check-in.
- `time_up`: `say` one short closing line, then `round_end` with `endedBy: "time_up"`.
- `ended_by_user`: `say` a brief acknowledgement, then `round_end` with `endedBy: "candidate"`.

`round_end` decides the verdict as `rubrics.md` describes, with `summary` and `practiceAdvice` as
`feedback.md` describes; the page shows the debrief. If the server refuses the verdict, fix exactly
what it lists (usually a quote that is not verbatim) and call it again. Then one line in the chat
("Round 1: REJECTED. The debrief is in the simulator.") and `listen`.
A round with a verdict is final: retrying it is not available yet, so never offer or suggest a retry.

## Text mode (only when the user asks to stay in the terminal)

Collect the briefing in the chat and call `session_create`. Present the plan in the chat and, once
accepted, `plan_save` it as `accepted`. Start rounds with `round_start` `mode: "text"`. After each
`say`, show the line as `**INTERVIEWER:** <line>` under a status line such as
`ROUND 1 · QUESTIONNAIRE · 14 MIN LEFT` (from `remainingSeconds`, in whole minutes rounded up), and
end your turn. The user's next message is the answer: pass it verbatim as `listen`'s `answer`.
Give the debrief from `feedback.md` in the chat.
