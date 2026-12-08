import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { sessionIdSchema } from "../store/schemas.ts";
import { respond, type ToolDeps } from "./context.ts";

export function registerListen(server: McpServer, { rounds }: ToolDeps): void {
  server.registerTool(
    "listen",
    {
      title: "Listen",
      description:
        "Wait for the next round event: answer, still_waiting (nothing yet; call listen again), or time_up. In this text-only version, pass the user's reply verbatim as `answer`.",
      inputSchema: z.object({
        sessionId: sessionIdSchema,
        answer: z
          .string()
          .min(1)
          .optional()
          .describe("The candidate's reply, verbatim and complete"),
      }),
    },
    ({ sessionId, answer }, ctx) =>
      respond(() => {
        const { run } = rounds.get(sessionId);
        if (answer !== undefined) run.submitAnswer(answer);
        return run.listen(ctx.mcpReq.signal);
      }),
  );
}
