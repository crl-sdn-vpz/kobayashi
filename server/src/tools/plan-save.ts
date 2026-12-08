import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { planSchema, sessionIdSchema } from "../store/schemas.ts";
import { respond, type ToolDeps } from "./context.ts";

export function registerPlanSave(server: McpServer, { store }: ToolDeps): void {
  server.registerTool(
    "plan_save",
    {
      title: "Save plan",
      description:
        "Save the interview plan the user accepted: rounds in order, each with signals marked must-have or not. Locked once a round starts.",
      inputSchema: z.object({ sessionId: sessionIdSchema, rounds: planSchema.shape.rounds }),
    },
    ({ sessionId, rounds }) =>
      respond(() => ({ saved: store.savePlan(sessionId, { rounds }), rounds: rounds.length })),
  );
}
