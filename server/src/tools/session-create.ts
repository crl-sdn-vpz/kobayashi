import type { McpServer } from "@modelcontextprotocol/server";
import { briefingSchema } from "@kobayashi/protocol";
import { respond, type ToolDeps } from "./context.ts";

export function registerSessionCreate(server: McpServer, { store, app }: ToolDeps): void {
  server.registerTool(
    "session_create",
    {
      title: "Create session",
      description:
        "Create a session from a briefing given in the chat (text mode). In the simulator page, the page creates it.",
      inputSchema: briefingSchema,
    },
    (briefing) =>
      respond(() => {
        const session = store.create(briefing);
        app.show("plan", session.id);
        return session;
      }),
  );
}
