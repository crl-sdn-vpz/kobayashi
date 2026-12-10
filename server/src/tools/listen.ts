import { sessionIdSchema } from "@kobayashi/protocol";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import type { Challenges, FinalTests } from "../challenge/challenges.ts";
import { KEEPALIVE_MS } from "../config.ts";
import type { ActiveRound } from "../engine/active-rounds.ts";
import type { RoundRun } from "../engine/round-run.ts";
import type { SessionStore } from "../store/session-store.ts";
import { KobayashiError } from "../errors.ts";
import { respond, type ToolDeps } from "./context.ts";

/** Each round's final test run, done once however often the end is returned. */
const finalRuns = new WeakMap<RoundRun, Promise<FinalTests>>();

export function registerListen(
  server: McpServer,
  { rounds, inbox, app, store, challenges }: ToolDeps,
): void {
  server.registerTool(
    "listen",
    {
      title: "Listen",
      description:
        "Wait, with no time limit, for what the user does next and return it. Waiting uses no tokens; if Claude Code moves this call to the background, end your turn and you will be resumed with the result. During a round: answer (with speech alternatives and startDelayMs), no_start (realistic pace: no answer started in time), ended_by_user, time_up. Coding rounds add checkpoint (the candidate's explanation, the selected lines and the diff since the last checkpoint), nudge_due (no checkpoint for a while: ask for one), quiet (nobody spoke for a while, though the candidate may be typing: prompt them to think aloud) and finalCode on time_up and ended_by_user. Code results say whether the candidate turned on autocomplete. Runnable coding rounds (planned with a stack) work on a project: checkpoints name the file and diff every changed file, results may carry `tests` (the candidate ran the visible tests: one line each), and the end carries finalProject and finalTests (every test, visible and hidden, on the final project: evidence for the review, never the verdict by itself). Whiteboard rounds return the same events with the board as text (boxes, connections, notes) and its diff; checkpoints carry the selected region and an image of it, and finalBoard an image of the whole board. Between rounds, from the simulator page: briefing_submitted, session_opened, plan_accepted, plan_change_requested, kit_installed (the user installed a stack's challenge kit), kit_skipped (the user runs those rounds without it), round_start_requested, session_ended (stop: make no further calls). In text mode, pass the user's reply verbatim as `answer`.",
      inputSchema: z.object({
        sessionId: sessionIdSchema.optional(),
        answer: z
          .string()
          .min(1)
          .optional()
          .describe("Text mode only: the candidate's reply, verbatim and complete"),
      }),
    },
    ({ sessionId, answer }, ctx) =>
      respond(async () => {
        const active = rounds.current();
        if (active) {
          if (sessionId && sessionId !== active.sessionId) rounds.get(sessionId);
          if (answer !== undefined)
            active.run.submitAnswer({ text: answer, source: "text", alternatives: [] });
        } else if (answer !== undefined) {
          throw new KobayashiError("no round is running, so there is nothing to answer");
        }
        const stopKeepAlive = keepAlive(ctx.mcpReq);
        try {
          return await app.whileListening<{ type: string }>(async () => {
            if (!active) return inbox.listen(ctx.mcpReq.signal);
            const result = await active.run.listen(ctx.mcpReq.signal);
            if (!("finalProject" in result)) return result;
            const finalTests = await finalTestsFor(active, store, challenges);
            return finalTests ? { ...result, finalTests } : result;
          });
        } finally {
          stopKeepAlive();
        }
      }),
  );
}

/** Runs every test on a runnable round's final project, once; null for other rounds. */
async function finalTestsFor(
  active: ActiveRound,
  store: SessionStore,
  challenges: Challenges,
): Promise<FinalTests | null> {
  const challenge = store.challenge(active.sessionId, active.round);
  const files = active.run.projectFiles();
  if (!challenge || !files) return null;
  let run = finalRuns.get(active.run);
  if (!run) {
    run = challenges.finalTests(challenge, files).then((result) => {
      active.run.recordFinalTests(result);
      return result;
    });
    finalRuns.set(active.run, run);
  }
  return run;
}

interface RequestContext {
  _meta?: { progressToken?: string | number };
  notify: (notification: {
    method: "notifications/progress";
    params: { progressToken: string | number; progress: number; message: string };
  }) => Promise<void>;
}

/**
 * Sends a progress notification every KEEPALIVE_MS while `listen` waits, so the host does not
 * drop the call as idle. Progress goes to Claude Code, not to the model: it costs no tokens.
 */
function keepAlive(request: RequestContext): () => void {
  const progressToken = request._meta?.progressToken;
  if (progressToken === undefined) return () => {};
  let progress = 0;
  const timer = setInterval(() => {
    progress += 1;
    request
      .notify({
        method: "notifications/progress",
        params: { progressToken, progress, message: "waiting for the user" },
      })
      .catch((error: unknown) => {
        process.stderr.write(`kobayashi: keep-alive progress failed: ${String(error)}\n`);
      });
  }, KEEPALIVE_MS);
  return () => clearInterval(timer);
}
