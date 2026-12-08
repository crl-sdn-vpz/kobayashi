import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { respond, type ToolDeps } from "./context.ts";

export function registerSessionList(server: McpServer, { store }: ToolDeps): void {
  server.registerTool(
    "session_list",
    {
      title: "List sessions",
      description: "List Kobayashi sessions, newest first, with how many rounds are done.",
      inputSchema: z.object({}),
    },
    () =>
      respond(() =>
        store.list().map((s) => {
          const states = store.roundStates(s.id);
          return {
            ...s,
            rounds: { planned: states.length, done: states.filter((r) => r === "done").length },
          };
        }),
      ),
  );
}
