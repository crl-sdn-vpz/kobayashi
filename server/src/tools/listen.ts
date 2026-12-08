import { sessionIdSchema } from "@kobayashi/protocol";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { KEEPALIVE_MS } from "../config.ts";
import { KobayashiError } from "../errors.ts";
import { respond, type ToolDeps } from "./context.ts";

export function registerListen(server: McpServer, { rounds, inbox, app }: ToolDeps): void {
  server.registerTool(
    "listen",
    {
      title: "Listen",
      description:
        "Wait, with no time limit, for what the user does next and return it. Waiting uses no tokens; if Claude Code moves this call to the background, end your turn and you will be resumed with the result. During a round: answer (with speech alternatives and startDelayMs), no_start (realistic pace: no answer started in time), ended_by_user, time_up. Coding rounds add checkpoint (the candidate's explanation, the selected lines and the diff since the last checkpoint), nudge_due (no checkpoint for a while: ask for one), quiet (nobody spoke for a while, though the candidate may be typing: prompt them to think aloud) and finalCode on time_up and ended_by_user. Code results say whether the candidate turned on autocomplete. Whiteboard rounds return the same events with the board as text (boxes, connections, notes) and its diff; checkpoints carry the selected region and an image of it, and finalBoard an image of the whole board. Between rounds, from the simulator page: briefing_submitted, session_opened, plan_accepted, plan_change_requested, round_start_requested, session_ended (stop: make no further calls). In text mode, pass the user's reply verbatim as `answer`.",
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
          return await app.whileListening<{ type: string }>(() =>
            active ? active.run.listen(ctx.mcpReq.signal) : inbox.listen(ctx.mcpReq.signal),
          );
        } finally {
          stopKeepAlive();
        }
      }),
  );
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
