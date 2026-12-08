import * as z from "zod/v4";
import {
  type Briefing,
  type Pace,
  alternativeSchema,
  briefingSchema,
  type Plan,
  type RoundType,
  type SayKind,
  type Session,
  sessionIdSchema,
  type VerdictFile,
} from "./domain.ts";

/** Browser -> server. Validated on arrival; anything else is refused. */
export const clientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("briefing_submit"), briefing: briefingSchema }),
  z.object({ type: z.literal("open_session"), sessionId: sessionIdSchema }),
  z.object({ type: z.literal("plan_accept"), sessionId: sessionIdSchema }),
  z.object({
    type: z.literal("plan_change"),
    sessionId: sessionIdSchema,
    request: z.string().trim().min(1).max(4000),
  }),
  z.object({
    type: z.literal("round_request"),
    sessionId: sessionIdSchema,
    round: z.number().int().min(1),
  }),
  z.object({
    type: z.literal("answer"),
    text: z.string().trim().min(1).max(20_000),
    alternatives: z.array(alternativeSchema).max(5),
    speakingMs: z.number().int().min(0),
    startDelayMs: z.number().int().min(0).optional(),
  }),
  z.object({ type: z.literal("no_start"), afterMs: z.number().int().min(0) }),
  z.object({ type: z.literal("end_round") }),
  z.object({ type: z.literal("end_session") }),
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

export type ViewName = "briefing" | "plan" | "round" | "debrief";

export interface TranscriptEntry {
  /** note: something the page recorded, such as a missed start in realistic pace. */
  speaker: "interviewer" | "candidate" | "note";
  text: string;
  elapsedMs: number;
  kind?: SayKind;
  speakingMs?: number;
  startDelayMs?: number;
}

export interface SessionSummary extends Session {
  rounds: { planned: number; done: number };
}

export interface ActiveRoundState {
  round: number;
  type: RoundType;
  title: string;
  minutes: number;
  pace: Pace;
  /** Time left when this state was sent; the page counts down from its own receipt time. */
  remainingMs: number;
  questions: number;
  vocabulary: string[];
  transcript: TranscriptEntry[];
}

export interface CurrentSession {
  session: Session;
  briefing: Briefing | null;
  researchSaved: boolean;
  plan: Plan | null;
  rounds: {
    round: number;
    state: "not_started" | "started" | "done";
    verdict: VerdictFile | null;
  }[];
  active: ActiveRoundState | null;
}

export interface AppState {
  /**
   * listening: Claude waits for the user and uses no tokens; working: Claude is thinking or acting;
   * stopped: the user ended the session and Claude has stopped.
   */
  modelState: "listening" | "working" | "stopped";
  /** How many times this server handed control back to Claude (each one is a model turn). */
  claudeTurns: number;
  sessions: SessionSummary[];
  current: CurrentSession | null;
  /** The view the server asks the page to show; `seq` grows each time it asks. */
  view: { name: ViewName; round: number | null; seq: number };
}

/** Server -> browser. */
export type ServerMessage =
  | { type: "state"; state: AppState }
  | { type: "speak"; id: number; text: string }
  | { type: "error"; message: string };
