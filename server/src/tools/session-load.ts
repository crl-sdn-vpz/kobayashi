import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { sessionIdSchema } from "@kobayashi/protocol";
import { respond, type ToolDeps } from "./context.ts";

export function registerSessionLoad(server: McpServer, { store, app }: ToolDeps): void {
  server.registerTool(
    "session_load",
    {
      title: "Load session",
      description: "Load a session: briefing, research, plan, and each round's state and verdict.",
      inputSchema: z.object({ sessionId: sessionIdSchema }),
    },
    ({ sessionId }) =>
      respond(() => {
        const session = store.session(sessionId);
        const plan = store.plan(sessionId);
        if (app.focusedSession() !== sessionId) app.show("plan", sessionId);
        return {
          session,
          briefing: store.readText(sessionId, "briefing.md"),
          research: store.readText(sessionId, "research.md"),
          plan,
          rounds: store.roundStates(sessionId).map((state, i) => ({
            round: i + 1,
            state,
            verdict: state === "done" ? store.verdict(sessionId, i + 1) : null,
          })),
        };
      }),
  );
}
