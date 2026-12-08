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
        "Coding rounds: replace the problem shown beside the editor, for example to add a requirement or unlock part 2. Give the whole problem, not only the change; the candidate's code stays. Say the change aloud too.",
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
