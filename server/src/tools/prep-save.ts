import { prepSchema, sessionIdSchema } from "@kobayashi/protocol";
import type { McpServer } from "@modelcontextprotocol/server";
import { KobayashiError } from "../errors.ts";
import { respond, roundNumberSchema, type ToolDeps } from "./context.ts";

export function registerPrepSave(server: McpServer, { store, app }: ToolDeps): void {
  server.registerTool(
    "prep_save",
    {
      title: "Save round prep",
      description:
        "Save what the candidate sees on the plan before a round: tips drawn from the plan and from earlier verdicts, and resources. Call it for round 1 once the plan is accepted, and for the next round after each round_end. Saving again replaces it.",
      inputSchema: prepSchema.extend({ sessionId: sessionIdSchema, round: roundNumberSchema }),
    },
    ({ sessionId, round, ...prep }) =>
      respond(() => {
        if (store.roundStates(sessionId)[round - 1] === "done")
          throw new KobayashiError(`round ${round} already has a verdict`);
        const path = store.savePrep(sessionId, round, prep);
        app.publish();
        return { saved: path };
      }),
  );
}
