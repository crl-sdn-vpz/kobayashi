import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { sessionIdSchema } from "../store/schemas.ts";
import { respond, type ToolDeps } from "./context.ts";

export function registerSay(server: McpServer, { rounds }: ToolDeps): void {
  server.registerTool(
    "say",
    {
      title: "Say",
      description:
        "Record the interviewer's next line in the running round. In this text-only version, also show the same line to the user.",
      inputSchema: z.object({
        sessionId: sessionIdSchema,
        text: z.string().min(1).describe("Exactly what the interviewer says, as it will be spoken"),
      }),
    },
    ({ sessionId, text }) =>
      respond(() => {
        const { run } = rounds.get(sessionId);
        run.say(text);
        return { remainingSeconds: run.remainingSeconds(), timeUp: run.isTimeUp() };
      }),
  );
}
