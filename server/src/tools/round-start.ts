import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { RoundRun } from "../engine/round-run.ts";
import { KobayashiError } from "../errors.ts";
import { sessionIdSchema } from "../store/schemas.ts";
import { respond, roundNumberSchema, type ToolDeps } from "./context.ts";

export function registerRoundStart(
  server: McpServer,
  { store, rounds, clock, stillWaitingMs }: ToolDeps,
): void {
  server.registerTool(
    "round_start",
    {
      title: "Start round",
      description:
        "Start a planned round: the server starts its timer and logs everything from here. Then loop say -> listen until time_up or the round is complete, and finish with round_end.",
      inputSchema: z.object({ sessionId: sessionIdSchema, round: roundNumberSchema }),
    },
    ({ sessionId, round }) =>
      respond(() => {
        const planned = store.plan(sessionId)?.rounds[round - 1];
        if (!planned)
          throw new KobayashiError(`session ${sessionId} has no planned round ${round}`);
        if (store.roundStates(sessionId)[round - 1] === "done") {
          throw new KobayashiError(`round ${round} already has a verdict`);
        }
        rounds.ensureIdle();
        const run = new RoundRun(
          {
            clock,
            durationMs: planned.minutes * 60_000,
            stillWaitingMs,
            log: (event, elapsedMs) => store.appendEvent(sessionId, round, { ...event, elapsedMs }),
          },
          planned.type,
          planned.minutes,
        );
        rounds.start({ sessionId, round, run });
        store.setStatus(sessionId, "in_progress");
        return { round, ...planned, remainingSeconds: run.remainingSeconds() };
      }),
  );
}
