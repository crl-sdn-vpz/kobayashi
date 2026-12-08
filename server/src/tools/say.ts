import { SAY_KINDS, sessionIdSchema } from "@kobayashi/protocol";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { respond, type ToolDeps } from "./context.ts";

export function registerSay(server: McpServer, { rounds, app, page }: ToolDeps): void {
  server.registerTool(
    "say",
    {
      title: "Say",
      description:
        "Say the interviewer's next line in the running round: the simulator page shows and speaks it. In text mode, also show the same line to the user in the chat.",
      inputSchema: z.object({
        sessionId: sessionIdSchema,
        text: z.string().min(1).describe("Exactly what the interviewer says, as it will be spoken"),
        kind: z
          .enum(SAY_KINDS)
          .default("other")
          .describe("question: a new main question; follow_up: probing the last answer"),
      }),
    },
    ({ sessionId, text, kind }) =>
      respond(() => {
        const { run } = rounds.get(sessionId);
        run.say(text, kind);
        app.speak(text);
        app.publish();
        return {
          remainingSeconds: run.remainingSeconds(),
          timeUp: run.isTimeUp(),
          pagesConnected: page.clientCount,
        };
      }),
  );
}
