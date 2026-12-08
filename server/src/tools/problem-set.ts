import { problemSchema, sessionIdSchema } from "@kobayashi/protocol";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { respond, type ToolDeps } from "./context.ts";

export function registerProblemSet(server: McpServer, { rounds, app }: ToolDeps): void {
  server.registerTool(
    "problem_set",
    {
      title: "Change the problem",
      description:
        "Coding and whiteboard rounds: replace the problem shown beside the editor or above the board, for example to add a requirement, record the requirements you agreed, or unlock part 2. Give the whole problem, not only the change; the candidate's code or board stays. Say the change aloud too.",
      inputSchema: z.object({ sessionId: sessionIdSchema, problem: problemSchema }),
    },
    ({ sessionId, problem }) =>
      respond(() => {
        const { run } = rounds.get(sessionId);
        run.setProblem(problem);
        app.publish();
        return { remainingSeconds: run.remainingSeconds() };
      }),
  );
}
