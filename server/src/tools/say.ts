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
        "Say the interviewer's next line in the running round: the simulator page shows and speaks it. In text mode, also show the same line to the user in the chat. If the candidate has started talking, the line is not said (`said: false`): call `listen` for their answer instead.",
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
        // The candidate started talking after what woke the model (a missed start, a quiet
        // spell): speaking now would talk over them. Closing lines are always said.
        if (run.candidateTalking() && !run.isEnding() && !run.isTimeUp())
          return {
            said: false,
            reason:
              "The candidate started talking: your line was not said. Call listen for their answer.",
            remainingSeconds: run.remainingSeconds(),
          };
        run.say(text, kind);
        app.speak(text);
        app.publish();
        return {
          said: true,
          remainingSeconds: run.remainingSeconds(),
          timeUp: run.isTimeUp(),
          pagesConnected: page.clientCount,
        };
      }),
  );
}
