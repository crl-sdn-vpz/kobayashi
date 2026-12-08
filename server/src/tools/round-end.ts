import type { McpServer } from "@modelcontextprotocol/server";
import { integrityReport } from "../engine/integrity.ts";
import { checkVerdict } from "../engine/verdict.ts";
import { KobayashiError } from "../errors.ts";
import {
  type Pace,
  type PaceStats,
  type StoredEvent,
  sessionIdSchema,
  verdictInputSchema,
} from "@kobayashi/protocol";
import { respond, roundNumberSchema, type ToolDeps } from "./context.ts";

export function registerRoundEnd(server: McpServer, { store, rounds, app }: ToolDeps): void {
  server.registerTool(
    "round_end",
    {
      title: "End round",
      description:
        "Stop the round and save its verdict. Every planned signal needs a result; met signals need evidence quoted verbatim from the candidate's answers. One unmet must-have means REJECTED. Rejected calls list what to fix. The result carries the round's integrity report: mention it in the debrief notes, never weigh it in the verdict. Then prep_save the next round.",
      inputSchema: verdictInputSchema.extend({
        sessionId: sessionIdSchema,
        round: roundNumberSchema,
      }),
    },
    ({ sessionId, round, ...input }) =>
      respond(() => {
        const planned = store.plan(sessionId)?.rounds[round - 1];
        if (!planned)
          throw new KobayashiError(`session ${sessionId} has no planned round ${round}`);
        const events = store.events(sessionId, round);
        if (!events.some((e) => e.type === "round_started"))
          throw new KobayashiError(`round ${round} never started`);
        const problems = checkVerdict(planned, events, input);
        if (problems.length > 0)
          throw new KobayashiError(`verdict not saved:\n- ${problems.join("\n- ")}`);

        const active = rounds.find(sessionId, round);
        const elapsedMs = active ? active.run.elapsedMs() : (events.at(-1)?.elapsedMs ?? 0);
        const byId = new Map(input.signals.map((s) => [s.id, s]));
        const path = store.saveVerdict(sessionId, round, {
          round,
          type: planned.type,
          title: planned.title,
          verdict: input.verdict,
          endedBy: input.endedBy,
          plannedMinutes: planned.minutes,
          elapsedSeconds: Math.round(elapsedMs / 1000),
          decidedAt: new Date().toISOString(),
          signals: planned.signals.map((s) => ({ ...s, ...byId.get(s.id) })),
          summary: input.summary,
          practiceAdvice: input.practiceAdvice,
          pace: paceStats(store.briefing(sessionId)?.pace ?? "relaxed", events),
        });
        const artifact = active?.run.artifactFile();
        if (artifact) store.saveArtifact(sessionId, round, artifact.name, artifact.content);
        const project = active?.run.projectFiles();
        if (project) store.saveWorkspace(sessionId, round, project);
        if (active) {
          active.run.end(input.verdict, input.endedBy);
          rounds.clear();
        } else {
          store.appendEvent(sessionId, round, {
            type: "round_ended",
            elapsedMs,
            verdict: input.verdict,
            endedBy: input.endedBy,
          });
        }
        const states = store.roundStates(sessionId);
        const complete = states.every((s) => s === "done");
        store.setStatus(sessionId, complete ? "complete" : "in_progress");
        app.show("debrief", sessionId, round);
        const next = states.indexOf("not_started");
        return {
          saved: path,
          verdict: input.verdict,
          nextRound: next >= 0 ? next + 1 : null,
          // Reported, never a reason to change the verdict; the page shows it on the debrief.
          integrity: integrityReport(store.events(sessionId, round)),
        };
      }),
  );
}

/** How quickly the candidate started answering, from the latest attempt at the round. */
export function paceStats(pace: Pace, events: StoredEvent[]): PaceStats {
  const attempt = events.slice(events.findLastIndex((e) => e.type === "round_started"));
  const delays = attempt
    .filter((e) => e.type === "answer" && typeof e.startDelayMs === "number")
    .map((e) => e.startDelayMs as number)
    .sort((a, b) => a - b);
  const mid = Math.floor(delays.length / 2);
  const median =
    delays.length === 0
      ? null
      : delays.length % 2
        ? (delays[mid] as number)
        : Math.round(((delays[mid - 1] as number) + (delays[mid] as number)) / 2);
  return {
    pace,
    answersTimed: delays.length,
    medianStartMs: median,
    missedStarts: attempt.filter((e) => e.type === "no_start").length,
  };
}
