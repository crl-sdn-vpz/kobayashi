import {
  type Challenge,
  NUDGE_AFTER_MS,
  type Problem,
  problemSchema,
  QUIET_AFTER_MS,
  sessionIdSchema,
} from "@kobayashi/protocol";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { RoundRun } from "../engine/round-run.ts";
import { KobayashiError } from "../errors.ts";
import type { SessionStore } from "../store/session-store.ts";
import { ensurePage, respond, roundNumberSchema, type ToolDeps } from "./context.ts";

export function registerRoundStart(server: McpServer, deps: ToolDeps): void {
  const { store, rounds, app, page, clock, challenges } = deps;
  server.registerTool(
    "round_start",
    {
      title: "Start round",
      description:
        "Start a planned round: the server starts its timer, shows the round in the simulator page (voice mode) and logs everything from here. Coding and whiteboard rounds need `problem`: the page shows it beside the editor or above the board. A coding round with a saved runnable problem (challenge_save) uses that one: leave `problem` out; the result carries it and its reference solution, for you only. With `previousQuestions` (and `previousProblem`), ask the same again; with `avoid`, choose different ones. Then loop say -> listen until time_up, ended_by_user or the round is complete, and finish with round_end.",
      inputSchema: z.object({
        sessionId: sessionIdSchema,
        round: roundNumberSchema,
        mode: z
          .enum(["voice", "text"])
          .default("voice")
          .describe("voice: in the simulator page; text: in this chat, when the user asked for it"),
        problem: problemSchema
          .optional()
          .describe(
            "Coding and whiteboard rounds only (required there, except a coding round with a problem saved by challenge_save): the problem the candidate works on",
          ),
      }),
    },
    ({ sessionId, round, mode, problem: given }) =>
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
        const work = planned.type === "coding" || planned.type === "whiteboard";
        const challenge = planned.stack ? store.challenge(sessionId, round) : null;
        const problem = challenge ? challengeProblem(challenge) : given;
        if (work && !problem)
          throw new KobayashiError(
            `${planned.type} rounds need \`problem\`: what the candidate works on`,
          );
        if (planned.type === "coding" && !problem?.language)
          throw new KobayashiError("coding rounds need `problem.language`: the starting language");
        if (work && mode === "text")
          throw new KobayashiError(
            `${planned.type} rounds need the simulator page's ${planned.type === "coding" ? "editor" : "board"} (voice mode)`,
          );
        rounds.ensureIdle();
        const pace = store.briefing(sessionId)?.pace ?? "relaxed";
        const pageInfo = mode === "voice" ? await ensurePage(page) : null;
        const run = new RoundRun(
          {
            clock,
            durationMs: planned.minutes * 60_000,
            log: (event, elapsedMs) => store.appendEvent(sessionId, round, { ...event, elapsedMs }),
            ...(work && problem
              ? {
                  [planned.type === "coding" ? "coding" : "whiteboard"]: {
                    problem,
                    nudgeAfterMs: NUDGE_AFTER_MS,
                    quietAfterMs: QUIET_AFTER_MS[pace],
                    ...(challenge
                      ? {
                          project: {
                            stack: challenge.stack,
                            files: challenges.startingFiles(challenge),
                            visibleTests: challenge.visibleTests,
                          },
                        }
                      : {}),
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
          ...(work
            ? {
                nudgeAfterMinutes: NUDGE_AFTER_MS / 60_000,
                quietAfterMinutes: QUIET_AFTER_MS[pace] / 60_000,
              }
            : {}),
          ...(challenge
            ? {
                problem,
                challenge: { requirements: challenge.requirements, solution: challenge.solution },
              }
            : {}),
          ...earlierAttempts(store, sessionId, round),
          page: pageInfo,
        };
      }),
  );
}

/** The saved runnable problem as the page shows it beside the project. */
function challengeProblem(challenge: Challenge): Problem {
  return {
    title: challenge.title,
    statement: challenge.statement,
    requirements: challenge.requirements.map((r, i) => `R${i + 1}: ${r}`),
    language: "typescript",
  };
}

/**
 * What earlier sessions (this one is a copy of) asked in this round. Practising with the same
 * questions reuses them; a retry with new ones avoids them.
 */
function earlierAttempts(store: SessionStore, sessionId: string, round: number) {
  const questions = store.previousQuestions(sessionId, round);
  const problems = store.previousProblems(sessionId, round);
  if (store.session(sessionId).repeatQuestions)
    return {
      previousQuestions: questions,
      ...(problems[0] ? { previousProblem: problems[0] } : {}),
    };
  return questions.length || problems.length ? { avoid: { questions, problems } } : {};
}
