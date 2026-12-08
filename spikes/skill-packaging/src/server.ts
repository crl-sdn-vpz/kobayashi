// Spike 3 server: reports what a plugin-launched stdio server sees (paths and plugin variables).
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";

serveStdio(() => {
  const server = new McpServer({ name: "kobayashi-spike", version: "0.0.0" });
  server.registerTool(
    "whereami",
    {
      description: "Reports the server's working directory, node version and plugin variables.",
      inputSchema: z.object({}),
    },
    async () => ({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            cwd: process.cwd(),
            node: process.version,
            CLAUDE_PLUGIN_ROOT: process.env.CLAUDE_PLUGIN_ROOT ?? null,
            CLAUDE_PLUGIN_DATA: process.env.CLAUDE_PLUGIN_DATA ?? null,
            CLAUDE_PROJECT_DIR: process.env.CLAUDE_PROJECT_DIR ?? null,
            KOBAYASHI_DATA: process.env.KOBAYASHI_DATA ?? null,
          }),
        },
      ],
    }),
  );
  return server;
});
