import { sessionIdSchema } from "@kobayashi/protocol";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { KobayashiError } from "../errors.ts";
import { respond, type ToolDeps } from "./context.ts";

export function registerListen(server: McpServer, { rounds, inbox, app }: ToolDeps): void {
  server.registerTool(
    "listen",
    {
      title: "Listen",
      description:
        "Wait for what the user does next and return it. During a round: answer (with speech alternatives), ended_by_user, time_up. Between rounds, in the simulator page: briefing_submitted, session_opened, plan_accepted, plan_change_requested, round_start_requested. still_waiting: nothing yet, call listen again. In text mode, pass the user's reply verbatim as `answer`.",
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
      respond(() => {
        const active = rounds.current();
        if (active) {
          if (sessionId && sessionId !== active.sessionId) rounds.get(sessionId);
          if (answer !== undefined)
            active.run.submitAnswer({ text: answer, source: "text", alternatives: [] });
          return app.whileListening(() => active.run.listen(ctx.mcpReq.signal));
        }
        if (answer !== undefined)
          throw new KobayashiError("no round is running, so there is nothing to answer");
        return app.whileListening(() => inbox.listen(ctx.mcpReq.signal));
      }),
  );
}
