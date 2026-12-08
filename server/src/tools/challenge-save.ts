import { challengeSchema, sessionIdSchema } from "@kobayashi/protocol";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { respond, roundNumberSchema, type ToolDeps } from "./context.ts";

export function registerChallengeSave(server: McpServer, { challenges, app }: ToolDeps): void {
  server.registerTool(
    "challenge_save",
    {
      title: "Save a runnable coding problem",
      description:
        'Save the problem for a coding round planned with a `stack`: starting files, visible and hidden tests, a reference solution and an optional mock API (challenges.md in the skill). The server accepts it only if the solution passes every test, the starting files build but fail a hidden test, and every test starts with the requirement it checks ("R2: …"). If not, it returns the failures: fix them and call again. After 3 failed attempts the round uses a built-in example instead. Call it for every such round once the plan is accepted.',
      inputSchema: z.object({
        sessionId: sessionIdSchema,
        round: roundNumberSchema,
        challenge: challengeSchema,
      }),
    },
    ({ sessionId, round, challenge }) =>
      respond(async () => {
        const result = await challenges.save(sessionId, round, challenge);
        app.publish();
        return result;
      }),
  );
}
