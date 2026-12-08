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
        "Coding rounds: the candidate's whole file as it is now, with line numbers; runnable rounds: one file of the project (`path`, or the one open in the editor) and the list of files. Whiteboard rounds: the board as text and an image of it. Checkpoints and nudges already carry the diff; call this only when you need the full picture.",
      inputSchema: z.object({
        sessionId: sessionIdSchema,
        path: z
          .string()
          .optional()
          .describe("Runnable coding rounds: the file to read, e.g. src/App.tsx"),
      }),
    },
    ({ sessionId, path }) =>
      respond(() => {
        const { run } = rounds.get(sessionId);
        let code: ReturnType<typeof run.codeArtifact>;
        try {
          code = run.codeArtifact(path);
        } catch (error) {
          throw new KobayashiError(error instanceof Error ? error.message : String(error));
        }
        if (code) return { ...code, remainingSeconds: run.remainingSeconds() };
        const board = run.boardArtifact();
        if (!board) throw new KobayashiError("this round has no code or board");
        const { image, ...rest } = board;
        return { ...rest, ...(image ? { image } : {}), remainingSeconds: run.remainingSeconds() };
      }),
  );
}
