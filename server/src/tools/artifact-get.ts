import { sessionIdSchema } from "@kobayashi/protocol";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { KobayashiError } from "../errors.ts";
import { respond, type ToolDeps } from "./context.ts";

export function registerArtifactGet(server: McpServer, { rounds }: ToolDeps): void {
  server.registerTool(
    "artifact_get",
    {
      title: "Read the code",
      description:
        "Coding rounds: the candidate's whole file as it is now, with line numbers. Checkpoints and nudges already carry the diff; call this only when you need the full picture.",
      inputSchema: z.object({ sessionId: sessionIdSchema }),
    },
    ({ sessionId }) =>
      respond(() => {
        const { run } = rounds.get(sessionId);
        const artifact = run.codeArtifact();
        if (!artifact) throw new KobayashiError("this round has no code: it is not a coding round");
        return { ...artifact, remainingSeconds: run.remainingSeconds() };
      }),
  );
}
