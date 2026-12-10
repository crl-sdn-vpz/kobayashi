import {
  type Briefing,
  PLAN_SOURCES,
  type PlannedRound,
  plannedRoundSchema,
  sessionIdSchema,
  WARMUP_MAX_MINUTES,
} from "@kobayashi/protocol";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { KobayashiError } from "../errors.ts";
import { respond, type ToolDeps } from "./context.ts";

/** Why a plan does not fit a quick warm-up briefing, or null when it fits (or is no warm-up). */
export function warmupProblem(briefing: Briefing | null, rounds: PlannedRound[]): string | null {
  if (!briefing?.warmup) return null;
  if (rounds.length !== 1 || (rounds[0]?.minutes ?? 0) > WARMUP_MAX_MINUTES)
    return `this session is a quick warm-up: plan exactly one round of at most ${WARMUP_MAX_MINUTES} minutes`;
  return null;
}

export function registerPlanSave(server: McpServer, { store, app, challenges }: ToolDeps): void {
  server.registerTool(
    "plan_save",
    {
      title: "Save plan",
      description:
        "Save the interview plan: rounds in order, each with signals marked must-have or not. 'proposed' shows it in the simulator page for the user to accept or change; 'accepted' is for plans the user accepted in the chat. Locked once a round starts.",
      inputSchema: z.object({
        sessionId: sessionIdSchema,
        status: z.enum(["proposed", "accepted"]).default("proposed"),
        source: z
          .enum(PLAN_SOURCES)
          .describe("official process, reconstruction from reports, or generic loop"),
        basis: z
          .string()
          .min(1)
          .describe("One or two sentences on what the plan is built from, shown to the user"),
        rounds: z.array(plannedRoundSchema).min(1),
      }),
    },
    ({ sessionId, ...plan }) =>
      respond(() => {
        const warmup = warmupProblem(store.briefing(sessionId), plan.rounds);
        if (warmup) throw new KobayashiError(warmup);
        const saved = store.savePlan(sessionId, plan);
        app.show("plan", sessionId);
        const stacks = new Set(plan.rounds.flatMap((r) => (r.stack ? [r.stack] : [])));
        const kitsToInstall = [...stacks].filter((stack) => challenges.stackMissing(stack));
        if (kitsToInstall.length === 0)
          return { saved, status: plan.status, rounds: plan.rounds.length };
        return {
          saved,
          status: plan.status,
          rounds: plan.rounds.length,
          kitsToInstall,
          note: "These kits are not installed. The page asks the user to install each one or run its rounds without tests; it is their choice, so do not ask. listen as usual: kit_installed or kit_skipped tells you which.",
        };
      }),
  );
}
