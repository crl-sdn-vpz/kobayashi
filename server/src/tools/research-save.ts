import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { linkSchema, sessionIdSchema } from "@kobayashi/protocol";
import { respond, type ToolDeps } from "./context.ts";

export function registerResearchSave(server: McpServer, { store, app }: ToolDeps): void {
  server.registerTool(
    "research_save",
    {
      title: "Save research",
      description:
        "Save findings about the company's interview process as markdown, with the source links. Replaces earlier research.",
      inputSchema: z.object({
        sessionId: sessionIdSchema,
        findings: z
          .string()
          .min(1)
          .describe("Markdown; label each claim's confidence as research.md describes"),
        sources: z.array(linkSchema).describe("Every link the findings cite"),
      }),
    },
    ({ sessionId, findings, sources }) =>
      respond(() => {
        const saved = store.saveResearch(sessionId, findings, sources);
        app.publish();
        return { saved };
      }),
  );
}
