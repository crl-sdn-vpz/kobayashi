import * as z from "zod/v4";
import {
  alternativeSchema,
  type BoardElement,
  type Briefing,
  boardImageSchema,
  boardSceneSchema,
  briefingSchema,
  CHALLENGE_STACKS,
  type ChallengeStack,
  CODE_LANGUAGES,
  type CodeLanguage,
  type IntegrityReport,
  type LineRange,
  lineRangeSchema,
  PACES,
  type Pace,
  type Plan,
  type Prep,
  type Preset,
  type Problem,
  type ProjectFile,
  projectFilesSchema,
  RESOURCE_MAX_FILES,
  type RoundType,
  resourceUploadSchema,
  type SayKind,
  type Session,
  sessionIdSchema,
  sourcePathSchema,
  type VerdictFile,
} from "./domain.ts";

/** Browser -> server. Validated on arrival; anything else is refused. */
export const clientMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("briefing_submit"),
    briefing: briefingSchema,
    /** Set when the user started over from a saved session's briefing. */
    copiedFrom: sessionIdSchema.optional(),
    /** Study material to keep in the session's resources/ folder. */
    resources: z.array(resourceUploadSchema).max(RESOURCE_MAX_FILES).optional(),
  }),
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
  /** Coding rounds: the editor's content, sent shortly after the candidate stops typing. */
  z.object({
    type: z.literal("code_update"),
    code: z.string().max(200_000),
    language: z.enum(CODE_LANGUAGES),
    autocomplete: z.boolean(),
  }),
  /** Whiteboard rounds: the scene after a change, and now and then a PNG of the whole board. */
  z.object({
    type: z.literal("board_update"),
    scene: boardSceneSchema,
    image: boardImageSchema.nullable(),
  }),
  /** Whiteboard rounds: the candidate explains a region (the selected shapes) or the whole board. */
  z.object({
    type: z.literal("board_checkpoint"),
    text: z.string().trim().max(20_000),
    alternatives: z.array(alternativeSchema).max(5),
    speakingMs: z.number().int().min(0),
    scene: boardSceneSchema,
    selection: z.array(z.string().max(100)).max(5000),
    image: boardImageSchema.nullable(),
  }),
  /** The candidate started talking, or their turn ended (answer sent or discarded): the interviewer waits for it, and coding rounds time the quiet from it. */
  z.object({ type: z.literal("talk"), talking: z.boolean() }),
  /** Coding rounds: the candidate explains a piece of code (or all of it, with no selection). */
  z.object({
    type: z.literal("checkpoint"),
    text: z.string().trim().max(20_000),
    alternatives: z.array(alternativeSchema).max(5),
    speakingMs: z.number().int().min(0),
    code: z.string().max(200_000),
    language: z.enum(CODE_LANGUAGES),
    selection: lineRangeSchema.nullable(),
    autocomplete: z.boolean(),
    /** Runnable rounds: the file `code` is, and the whole project as it stands. */
    file: sourcePathSchema.optional(),
    files: projectFilesSchema.optional(),
  }),
  /** Runnable coding rounds: the project's files, sent shortly after the candidate stops typing. */
  z.object({
    type: z.literal("project_update"),
    files: projectFilesSchema,
    active: sourcePathSchema,
    autocomplete: z.boolean(),
  }),
  /** Runnable coding rounds: run the visible tests on the project as last sent. */
  z.object({ type: z.literal("run_tests") }),
  /** Runnable coding rounds: build the live preview from the project as last sent. */
  z.object({ type: z.literal("preview_request") }),
  /** Runnable coding rounds without a UI: run src/main.ts from the project as last sent. */
  z.object({ type: z.literal("run_script") }),
  z.object({ type: z.literal("end_round") }),
  /** Integrity: the page lost or regained focus during a round. */
  z.object({ type: z.literal("focus"), away: z.boolean() }),
  /** Integrity: something was pasted into the editor (from `startLine`) or onto the board. */
  z.object({
    type: z.literal("paste"),
    where: z.enum(["code", "board"]),
    chars: z.number().int().min(0),
    lines: z.number().int().min(0),
    startLine: z.number().int().min(1).optional(),
  }),
  /** Integrity: single-key typing far faster than hand typing. */
  z.object({
    type: z.literal("typing_burst"),
    chars: z.number().int().min(1),
    ms: z.number().int().min(0),
  }),
  /** Integrity: the candidate's statement about outside help, asked before the verdict. */
  z.object({
    type: z.literal("self_declare"),
    sessionId: sessionIdSchema,
    round: z.number().int().min(1),
    noHelp: z.boolean(),
  }),
  z.object({
    type: z.literal("practise_again"),
    sessionId: sessionIdSchema,
    questions: z.enum(["same", "new"]),
    /** Start this round of the copy straight away. */
    round: z.number().int().min(1).optional(),
  }),
  /** Start a session from a preset: its plan is accepted as it is, with no planning by Claude. */
  z.object({
    type: z.literal("preset_use"),
    presetId: z.string().min(1).max(100),
    pace: z.enum(PACES),
    company: z.string().trim().min(1).max(200).optional(),
  }),
  z.object({
    type: z.literal("archive_session"),
    sessionId: sessionIdSchema,
    archived: z.boolean(),
  }),
  z.object({ type: z.literal("end_session") }),
  /** Install a stack's challenge kit: the user agreed to the download (docs/adr/0009). */
  z.object({ type: z.literal("kit_install"), stack: z.enum(CHALLENGE_STACKS) }),
  /** Run this session's rounds on that stack without the kit: a plain editor, no tests. */
  z.object({
    type: z.literal("kit_skip"),
    sessionId: sessionIdSchema,
    stack: z.enum(CHALLENGE_STACKS),
  }),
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
  /** Set on a coding checkpoint: the lines explained, or null for the whole file. */
  checkpoint?: LineRange | null;
  /** Set on a whiteboard checkpoint: the shapes explained, or null for the whole board. */
  region?: string[] | null;
}

export interface BoardState {
  problem: Problem | null;
  scene: BoardElement[];
  checkpoints: number;
  sinceCheckpointMs: number;
  nudgeAfterMs: number;
  quietMs: number;
  quietAfterMs: number;
}

/** A test run as the page shows it (and, summed up, Claude). */
export interface TestRunView {
  /** False when the project did not build: see buildErrors. */
  built: boolean;
  buildErrors: { file?: string; line?: number; text: string }[];
  tests: { name: string; passed: boolean; error?: string }[];
  /** What the code and tests printed, cut short. */
  output: string;
  timedOut: boolean;
}

/** A run of src/main.ts: what it printed. */
export interface ScriptRunView {
  built: boolean;
  buildErrors: { file?: string; line?: number; text: string }[];
  output: string;
  exitCode: number | null;
  timedOut: boolean;
}

/** Runnable coding rounds: the candidate's project, its tests and its preview. */
export interface ProjectState {
  stack: ChallengeStack;
  files: ProjectFile[];
  /** The file open in the editor. */
  active: string;
  /** The tests the candidate can run, read-only. */
  visibleTests: { name: string; content: string }[];
  testing: boolean;
  lastTests: TestRunView | null;
  /** What Run does: the live preview (UI stacks) or a run of src/main.ts. */
  runs: "preview" | "script";
  /** The file Run executes in script stacks (src/main.ts, src/main.py). */
  entry: string;
  script: { running: boolean; result: ScriptRunView | null };
  preview: {
    building: boolean;
    /** Same-origin path of the latest built preview; null before the first build. */
    url: string | null;
    errors: { file?: string; line?: number; text: string }[];
    /** Grows with each build, so the page reloads the frame. */
    seq: number;
  };
}

export interface CodingState {
  problem: Problem | null;
  code: string;
  language: CodeLanguage;
  checkpoints: number;
  /** Time since the last checkpoint (or the start) when this state was sent. */
  sinceCheckpointMs: number;
  nudgeAfterMs: number;
  /** Time since anyone spoke when this state was sent; 0 while the candidate talks. */
  quietMs: number;
  quietAfterMs: number;
  autocomplete: boolean;
  /** Runnable coding rounds only: the project replaces the single file. */
  project: ProjectState | null;
}

export interface PresetSummary extends Omit<Preset, "rounds"> {
  rounds: { type: RoundType; title: string; minutes: number; scripted: number }[];
}

export interface SessionSummary extends Session {
  rounds: { planned: number; done: number };
  /** The verdict of the last round finished, null before any. */
  lastVerdict: "PASS" | "REJECTED" | null;
  /** So the page can start a new session from it. */
  briefing: Briefing | null;
}

export interface ActiveRoundState {
  sessionId: string;
  round: number;
  type: RoundType;
  title: string;
  minutes: number;
  pace: Pace;
  /** Time left when this state was sent; the page counts down from its own receipt time. */
  remainingMs: number;
  /** The candidate ended the round or time ran out: the clock is stopped and the verdict is next. */
  ending: boolean;
  questions: number;
  vocabulary: string[];
  transcript: TranscriptEntry[];
  /** Coding rounds only. */
  coding: CodingState | null;
  /** Whiteboard rounds only. */
  board: BoardState | null;
  /** So far in this round; the page shows pastes and asks for the self-declaration. */
  integrity: IntegrityReport | null;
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
    /** What to do before this round: written by Claude, null until it has. */
    prep: Prep | null;
    /**
     * Runnable coding rounds: Claude is writing the problem (preparing), it passed the server's
     * checks (ready), or a built-in example replaced it (example). Null for other rounds.
     */
    challenge: "preparing" | "ready" | "example" | null;
    /** From the round's event log; null before it starts. */
    integrity: IntegrityReport | null;
  }[];
  /** File names of the study material in the session's resources/ folder. */
  resources: string[];
  active: ActiveRoundState | null;
  /** The user asked to start this round and Claude is preparing it. */
  startingRound: number | null;
}

/** A stack's challenge kit on this machine (docs/adr/0009). */
export type KitView = { stack: ChallengeStack; approxMb: number } & (
  | { state: "ready" | "missing" | "installing" }
  | { state: "failed"; error: string }
);

export interface AppState {
  /**
   * starting: Claude has not reached Kobayashi yet (the launcher just started it);
   * listening: Claude waits for the user and uses no tokens; working: Claude is thinking or acting;
   * stopped: the user ended the session and Claude has stopped.
   */
  modelState: "starting" | "listening" | "working" | "stopped";
  /** How many times this server handed control back to Claude (each one is a model turn). */
  claudeTurns: number;
  /** Started by the kobayashi command: ending the session stops Claude and the server. */
  appMode: boolean;
  sessions: SessionSummary[];
  /** Loops designed ahead (docs/adr/0005), without their scripts: questions stay a surprise. */
  presets: PresetSummary[];
  current: CurrentSession | null;
  kits: KitView[];
  /** The view the server asks the page to show; `seq` grows each time it asks. */
  view: { name: ViewName; round: number | null; seq: number };
}

/** Server -> browser. */
export type ServerMessage =
  | { type: "state"; state: AppState }
  | { type: "speak"; id: number; text: string }
  | { type: "error"; message: string }
  /** The server is stopping (Claude exited): nothing more will happen on this page. */
  | { type: "shutdown" };
