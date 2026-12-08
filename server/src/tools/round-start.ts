import {
  NUDGE_AFTER_MS,
  problemSchema,
  QUIET_AFTER_MS,
  sessionIdSchema,
} from "@kobayashi/protocol";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { RoundRun } from "../engine/round-run.ts";
import { KobayashiError } from "../errors.ts";
import { ensurePage, respond, roundNumberSchema, type ToolDeps } from "./context.ts";

export function registerRoundStart(server: McpServer, deps: ToolDeps): void {
  const { store, rounds, app, page, clock } = deps;
  server.registerTool(
    "round_start",
    {
      title: "Start round",
      description:
        "Start a planned round: the server starts its timer, shows the round in the simulator page (voice mode) and logs everything from here. Coding rounds need `problem`: the page shows it beside the editor. Then loop say -> listen until time_up, ended_by_user or the round is complete, and finish with round_end.",
      inputSchema: z.object({
        sessionId: sessionIdSchema,
        round: roundNumberSchema,
        mode: z
          .enum(["voice", "text"])
          .default("voice")
          .describe("voice: in the simulator page; text: in this chat, when the user asked for it"),
        problem: problemSchema
          .optional()
          .describe("Coding rounds only (required there): the problem the candidate solves"),
      }),
    },
    ({ sessionId, round, mode, problem }) =>
      respond(async () => {
        const plan = store.plan(sessionId);
        const planned = plan?.rounds[round - 1];
        if (!plan || !planned)
          throw new KobayashiError(`session ${sessionId} has no planned round ${round}`);
        if (plan.status !== "accepted")
          throw new KobayashiError("the plan is still proposed; the user must accept it");
        if (store.roundStates(sessionId)[round - 1] === "done") {
          throw new KobayashiError(`round ${round} already has a verdict`);
        }
        if (planned.type === "coding" && !problem)
          throw new KobayashiError("coding rounds need `problem`: what the candidate will build");
        if (planned.type === "coding" && mode === "text")
          throw new KobayashiError("coding rounds need the simulator page's editor (voice mode)");
        rounds.ensureIdle();
        const pace = store.briefing(sessionId)?.pace ?? "relaxed";
        const pageInfo = mode === "voice" ? await ensurePage(page) : null;
        const run = new RoundRun(
          {
            clock,
            durationMs: planned.minutes * 60_000,
            log: (event, elapsedMs) => store.appendEvent(sessionId, round, { ...event, elapsedMs }),
            ...(planned.type === "coding" && problem
              ? {
                  coding: {
                    problem,
                    nudgeAfterMs: NUDGE_AFTER_MS,
                    quietAfterMs: QUIET_AFTER_MS[pace],
                  },
                }
              : {}),
          },
          planned.type,
          planned.minutes,
        );
        rounds.start({ sessionId, round, run });
        store.setStatus(sessionId, "in_progress");
        app.show("round", sessionId, round);
        return {
          round,
          ...planned,
          remainingSeconds: run.remainingSeconds(),
          mode,
          pace,
          ...(planned.type === "coding"
            ? {
                nudgeAfterMinutes: NUDGE_AFTER_MS / 60_000,
                quietAfterMinutes: QUIET_AFTER_MS[pace] / 60_000,
              }
            : {}),
          ...(store.session(sessionId).repeatQuestions
            ? { previousQuestions: store.previousQuestions(sessionId, round) }
            : {}),
          page: pageInfo,
        };
      }),
  );
}
