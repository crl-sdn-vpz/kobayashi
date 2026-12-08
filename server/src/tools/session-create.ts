import type { McpServer } from "@modelcontextprotocol/server";
import { briefingSchema } from "../store/schemas.ts";
import { respond, type ToolDeps } from "./context.ts";

export function registerSessionCreate(server: McpServer, { store }: ToolDeps): void {
  server.registerTool(
    "session_create",
    {
      title: "Create session",
      description:
        "Create a Kobayashi interview session from the user's briefing. Needs a job description or at least one topic.",
      inputSchema: briefingSchema,
    },
    (briefing) => respond(() => store.create(briefing)),
  );
}
