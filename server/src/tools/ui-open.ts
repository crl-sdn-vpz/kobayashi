import { sessionIdSchema } from "@kobayashi/protocol";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { ensurePage, respond, roundNumberSchema, type ToolDeps } from "./context.ts";

export function registerUiOpen(server: McpServer, { store, app, page }: ToolDeps): void {
  server.registerTool(
    "ui_open",
    {
      title: "Open simulator",
      description:
        "Open the simulator page in the user's browser (or point an open page) at a view: 'briefing' for a new session, 'plan' or 'debrief' for an existing one. Then call listen to wait for what the user does there.",
      inputSchema: z.object({
        view: z.enum(["briefing", "plan", "debrief"]).default("briefing"),
        sessionId: sessionIdSchema.optional().describe("Required for 'plan' and 'debrief'"),
        round: roundNumberSchema.optional().describe("For 'debrief': which round"),
      }),
    },
    ({ view, sessionId, round }) =>
      respond(async () => {
        if (sessionId) store.session(sessionId);
        app.show(view, view === "briefing" ? null : (sessionId ?? null), round ?? null);
        return await ensurePage(page);
      }),
  );
}
