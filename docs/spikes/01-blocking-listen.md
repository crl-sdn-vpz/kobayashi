# Spike 1: Blocking `listen`

**Question.** How long can an MCP tool call stay open in Claude Code before it times out? What
should the `still_waiting` interval be?

**Setup.** `spikes/blocking-listen/src/server.ts` is a toy stdio server built on MCP TypeScript SDK
v2 (`@modelcontextprotocol/server` 2.4.0). Its `wait` tool blocks for N seconds and can send
progress notifications. It logs start, progress, abort and end as JSON lines. Tested with Claude
Code 2.1.339 on WSL2 on 2026-12-07, headless (`claude -p`) and interactive (driven through tmux).

## Docs (code.claude.com/docs/en/mcp, env-vars)

- `MCP_TOOL_TIMEOUT` or a server's `"timeout"` in `.mcp.json` sets a hard wall-clock limit. The
  default is about 28 hours. Progress notifications do not extend it.
- Idle timeout (`CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT`): 30 minutes for stdio servers. Progress counts as
  activity.
- `CLAUDE_CODE_MCP_AUTO_BACKGROUND_MS` (default 120000, 0 disables): any MCP call still running after
  2 minutes is moved to a background task.
- The MCP tasks extension (spec 2026-07-28) is supported by Claude Code but has no server-side
  helper in SDK 2.4.0. We don't need it.

## Results

| Run | Mode        | Call                                | Outcome                                                                                                                                                                                    |
| --- | ----------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| e1  | headless    | 30 s                                | Returned normally in the same turn                                                                                                                                                         |
| e2  | headless    | 150 s                               | Returned normally in the same turn, so no auto-background in `-p`                                                                                                                          |
| e3  | headless    | 330 s, progress every 30 s          | Returned normally; the client sends a `progressToken` on every call                                                                                                                        |
| e4  | headless    | 330 s, no progress                  | Returned normally                                                                                                                                                                          |
| e5  | headless    | 40 s with server `"timeout": 20000` | Error `MCP server "spike" tool "wait" timed out after 20s`; the server's `AbortSignal` fired (`Request timed out`)                                                                         |
| e6  | interactive | 200 s                               | At about 2:10 the call **moved to a background task** and the model ended its turn ("still running in the background"). When it finished, Claude Code re-invoked the model with the result |
| e7  | interactive | 60 s, user pressed Esc              | Server signal aborted with reason `user-cancel`                                                                                                                                            |

## Other findings

- **The wall clock drifts on this machine.** Every server-measured duration ran long (30→32.3 s,
  330→353.6 s). A standalone check found `Date.now()` running about 16% fast against
  `performance.now()` (17.46 s against 15.05 s). Timers were accurate; WSL2 was stepping the wall
  clock. The round engine must measure time with a monotonic clock (`performance.now()`) and use
  `Date` only for log timestamps.
- In headless runs the plugin tool was _deferred_: the model needed one ToolSearch call before the
  first use. This costs one extra step per session, and is a reason for the skill to name its
  tools exactly.
- The server's working directory is the user's project, not the server folder (see spike 3).

## Decision

- **`listen` returns `still_waiting` after 90 seconds** of monotonic time with no event. This stays
  under the 2-minute auto-background threshold, with margin, so a round remains one unbroken
  `say` → `listen` loop in interactive sessions. It is a single constant in the server config.
- `listen` resolves at the earliest of: next event, round deadline (`time_up`), nudge time
  (`nudge_due`), 90 s (`still_waiting`). The server keeps all timing; the model never sleeps or polls.
- A cancelled `listen` (Esc or timeout) must not consume an event: events stay queued in the log and
  the next `listen` returns them. Cancellation is not `ended_by_user`; that comes from the UI.
- No progress notifications or tasks extension needed for keep-alive. We don't ask users to change
  `CLAUDE_CODE_MCP_AUTO_BACKGROUND_MS`.

The architecture holds.

**Superseded (2026-12-08, docs/adr/0002).** The 90-second `still_waiting` woke the model every
90 seconds while the user was idle, which costs tokens for nothing. Run e6 above shows the
alternative: a call moved to the background ends the model's turn, and Claude Code resumes the
model when it returns. `listen` now waits with no limit and sends progress notifications to stay
clear of the idle timeout.
