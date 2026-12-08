import * as z from "zod/v4";

// Before any schema exists: stop Zod probing `new Function`. The simulator page's CSP forbids it,
// and the browser reports the probe as a violation even though Zod catches the error.
z.config({ jitless: true });

export const SESSION_ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
export const sessionIdSchema = z.string().regex(SESSION_ID, "not a Kobayashi session id");

export const ROUND_TYPES = [
  "questionnaire",
  "coding",
  "whiteboard",
  "behavioural",
  "assessment",
] as const;
export type RoundType = (typeof ROUND_TYPES)[number];
/** Round types the simulator can run today: each needs a playbook in skills/kobayashi/rounds/. */
export const RUNNABLE_ROUND_TYPES: readonly RoundType[] = ["questionnaire", "coding", "whiteboard"];

/** Languages the coding round's editor highlights (Monaco language ids). */
export const CODE_LANGUAGES = [
  "python",
  "typescript",
  "javascript",
  "java",
  "go",
  "cpp",
  "csharp",
  "rust",
  "kotlin",
  "swift",
  "ruby",
  "php",
] as const;
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

/** Coding rounds: the interviewer asks for a checkpoint after this long without one. */
export const NUDGE_AFTER_MS = 10 * 60_000;

/**
 * Coding rounds: the interviewer reacts after this long with nobody speaking (typing does not
 * count). Real interviewers expect candidates to think aloud.
 */
export const QUIET_AFTER_MS: Record<Pace, number> = { relaxed: 4 * 60_000, realistic: 2 * 60_000 };
/** The page warns the candidate this long before the interviewer reacts to the quiet. */
export const QUIET_WARNING_MS = 60_000;

export const problemSchema = z.object({
  title: z.string().min(1).max(200),
  statement: z.string().min(1).max(4000).describe("The task as the interviewer would state it"),
  requirements: z
    .array(z.string().min(1).max(500))
    .max(20)
    .default([])
    .describe("Short bullet points: inputs, outputs, constraints"),
  language: z
    .enum(CODE_LANGUAGES)
    .optional()
    .describe("Coding rounds (required there): starting language; the candidate can switch"),
  starterCode: z
    .string()
    .max(20_000)
    .optional()
    .describe("Signature or skeleton to start from; omit for an empty editor"),
});
export type Problem = z.infer<typeof problemSchema>;

/**
 * One Excalidraw element, with the fields Kobayashi reads; the rest is kept as is, so the page can
 * restore the scene.
 */
export const boardElementSchema = z
  .object({
    id: z.string().max(100),
    type: z.string().max(40),
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
    isDeleted: z.boolean().optional(),
    text: z.string().max(5000).optional(),
    containerId: z.string().nullable().optional(),
    startBinding: z.object({ elementId: z.string() }).loose().nullable().optional(),
    endBinding: z.object({ elementId: z.string() }).loose().nullable().optional(),
  })
  .loose();
export type BoardElement = z.infer<typeof boardElementSchema>;
export const boardSceneSchema = z.array(boardElementSchema).max(5000);

/** A PNG of the board or a region, base64 without the data: prefix. */
export const boardImageSchema = z
  .string()
  .max(4_000_000)
  .regex(/^[A-Za-z0-9+/=]*$/);

/** Lines the candidate selected for a checkpoint, 1-based and inclusive. */
export const lineRangeSchema = z
  .object({ startLine: z.number().int().min(1), endLine: z.number().int().min(1) })
  .refine((r) => r.endLine >= r.startLine, { message: "endLine before startLine" });
export type LineRange = z.infer<typeof lineRangeSchema>;

export const linkSchema = z.object({
  title: z.string().min(1).optional(),
  url: z.url(),
});

export const PACES = ["realistic", "relaxed"] as const;
export type Pace = (typeof PACES)[number];
/** Realistic pace: seconds the candidate has, after a question is spoken, to start answering. */
export const ANSWER_WINDOW_MS = 5_000;

export const briefingSchema = z
  .object({
    role: z.string().trim().min(1).describe("Role title, e.g. 'Backend Engineer'"),
    seniority: z.string().trim().min(1).describe("e.g. 'junior', 'mid', 'senior', 'staff'"),
    company: z.string().trim().min(1).optional().describe("Target company, if any"),
    jobDescription: z.string().trim().min(1).optional(),
    topics: z
      .array(z.string().min(1))
      .optional()
      .describe("Topics to cover when there is no job description"),
    knownQuestions: z.array(z.string().min(1)).optional(),
    notes: z.string().trim().min(1).optional(),
    pace: z
      .enum(PACES)
      .optional()
      .describe(
        "realistic: answers must start within 5 s of a question; relaxed (default): no limit",
      ),
    links: z
      .array(linkSchema)
      .optional()
      .describe("Study material or reference links the user gave"),
  })
  .refine((b) => b.jobDescription !== undefined || (b.topics?.length ?? 0) > 0, {
    message: "give a job description or at least one topic",
  });
export type Briefing = z.infer<typeof briefingSchema>;

export const sessionStatusSchema = z.enum(["briefed", "planned", "in_progress", "complete"]);

export const sessionSchema = z.object({
  id: sessionIdSchema,
  role: z.string(),
  seniority: z.string(),
  company: z.string().nullable(),
  created: z.iso.datetime(),
  status: sessionStatusSchema,
  copiedFrom: sessionIdSchema.nullable(),
  /** A practice copy that asks the same main questions as the session it was copied from. */
  repeatQuestions: z.boolean().default(false),
});
export type Session = z.infer<typeof sessionSchema>;

export const signalSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]*$/, "kebab-case id")
    .describe("Short kebab-case id, unique within the round"),
  description: z.string().min(1).describe("Observable behaviour the interviewer looks for"),
  mustHave: z.boolean().describe("true: unmet means REJECTED at this seniority"),
});

export const plannedRoundSchema = z
  .object({
    type: z.enum(ROUND_TYPES),
    title: z.string().min(1),
    minutes: z.number().int().min(5).max(180),
    focus: z.string().min(1).describe("What the round covers"),
    signals: z.array(signalSchema).min(1),
    problemSeed: z.string().min(1).optional().describe("Problem or question theme to start from"),
    vocabulary: z
      .array(z.string().min(1))
      .max(50)
      .optional()
      .describe("Technical terms the candidate is likely to say; biases speech recognition"),
  })
  .refine((r) => r.signals.some((s) => s.mustHave), {
    message: "each round needs at least one must-have signal",
  })
  .refine((r) => new Set(r.signals.map((s) => s.id)).size === r.signals.length, {
    message: "signal ids must be unique within a round",
  });
export type PlannedRound = z.infer<typeof plannedRoundSchema>;

export const PLAN_SOURCES = ["official", "reconstruction", "generic"] as const;

export const planSchema = z.object({
  /** M1 plans on disk have no status: they were saved after the user accepted them. */
  status: z.enum(["proposed", "accepted"]).default("accepted"),
  source: z
    .enum(PLAN_SOURCES)
    .optional()
    .describe("official process, reconstruction from reports, or generic loop"),
  basis: z
    .string()
    .min(1)
    .optional()
    .describe("One or two sentences on what the plan is built from"),
  rounds: z.array(plannedRoundSchema).min(1),
});
export type Plan = z.infer<typeof planSchema>;

export const evidenceSchema = z.object({
  quote: z
    .string()
    .min(1)
    .describe("Verbatim words from one of the candidate's answers in this round"),
  note: z
    .string()
    .min(1)
    .optional()
    .describe("Why this quote supports the result; the inferred reading if garbled"),
});

export const signalResultSchema = z.object({
  id: z.string(),
  met: z.boolean(),
  evidence: z.array(evidenceSchema),
  note: z.string().min(1).optional().describe("e.g. 'not probed: ran out of time'"),
  strongAnswer: z
    .string()
    .min(1)
    .describe(
      "What a strong answer for this signal covers, at the plan's seniority: 2 to 4 sentences the candidate can learn from",
    ),
});

export const END_REASONS = ["time_up", "interviewer", "candidate"] as const;

export const verdictInputSchema = z.object({
  verdict: z.enum(["PASS", "REJECTED"]),
  signals: z.array(signalResultSchema),
  summary: z.string().min(1),
  practiceAdvice: z.array(z.string().min(1)).min(1),
  endedBy: z.enum(END_REASONS),
});
export type VerdictInput = z.infer<typeof verdictInputSchema>;

/** rounds/<n>/verdict.json */
export interface VerdictFile {
  round: number;
  type: RoundType;
  title: string;
  verdict: "PASS" | "REJECTED";
  endedBy: (typeof END_REASONS)[number];
  plannedMinutes: number;
  elapsedSeconds: number;
  decidedAt: string;
  signals: (z.infer<typeof signalSchema> & Partial<z.infer<typeof signalResultSchema>>)[];
  summary: string;
  practiceAdvice: string[];
  /** How quickly answers started; absent in verdicts saved before it was recorded. */
  pace?: PaceStats;
}

export interface PaceStats {
  pace: Pace;
  answersTimed: number;
  medianStartMs: number | null;
  missedStarts: number;
}

export const SAY_KINDS = ["question", "follow_up", "other"] as const;
export type SayKind = (typeof SAY_KINDS)[number];

export const alternativeSchema = z.object({
  text: z.string(),
  confidence: z.number().min(0).max(1),
});
export type Alternative = z.infer<typeof alternativeSchema>;

/** One line of rounds/<n>/events.jsonl. */
export const storedEventSchema = z
  .object({
    seq: z.number().int(),
    t: z.iso.datetime(),
    elapsedMs: z.number(),
    type: z.string(),
  })
  .loose();
export type StoredEvent = z.infer<typeof storedEventSchema>;

/**
 * Integrity (KICKOFF): reported, never enforced, and never changes a verdict. Counted from the
 * latest attempt at a round in its event log.
 */
export interface IntegrityReport {
  /** Times the candidate left the page for longer than FOCUS_LOSS_MIN_MS. */
  focusLosses: number;
  awayMs: number;
  /** Pastes into the editor or onto the board. */
  pastes: number;
  pastedChars: number;
  /** Stretches of single-key typing far above hand speed. */
  typingBursts: number;
  /** Answers that started after a long silence and ran long and fluent. */
  silentThenFluent: number;
  /** The candidate's own statement: true = no outside help; null = not answered. */
  selfDeclared: boolean | null;
}

/** Leaving the page for less than this (a dialog, a stray click) is not reported. */
export const FOCUS_LOSS_MIN_MS = 2000;
/** Single-key typing faster than this many characters a second, sustained, is a burst. */
export const BURST_CHARS = 40;
export const BURST_WINDOW_MS = 2000;
/** An answer counts as "silent, then fluent" past both of these. */
export const SILENT_START_MS = 30_000;
export const FLUENT_SPEAKING_MS = 45_000;

/** rounds/<n>/prep.json: what the candidate sees before a round (the plan view's aside). */
export const prepSchema = z.object({
  note: z
    .string()
    .min(1)
    .max(600)
    .optional()
    .describe("One or two sentences linking earlier results to this round; omit before round 1"),
  tips: z
    .array(z.string().min(1).max(300))
    .min(1)
    .max(5)
    .describe("Concrete things to do in this round, e.g. 'State the brute-force answer first'"),
  resources: z
    .array(
      z.object({
        title: z.string().min(1).max(200),
        url: z
          .url({ protocol: /^https?$/ })
          .optional()
          .describe("Only from the research or the briefing's links; omit for an uploaded file"),
        detail: z.string().min(1).max(120).optional().describe("e.g. '20 min read'"),
      }),
    )
    .max(6)
    .default([]),
});
export type Prep = z.infer<typeof prepSchema>;

/** Study material uploaded with the briefing, kept in the session's resources/ folder. */
export const RESOURCE_EXTENSIONS = [".pdf", ".md", ".txt"] as const;
export const RESOURCE_MAX_BYTES = 10 * 1024 * 1024;
export const RESOURCE_MAX_FILES = 3;
export const resourceNameSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,99}$/, "use letters, digits, spaces, . _ - ( )")
  .refine((name) => RESOURCE_EXTENSIONS.some((ext) => name.toLowerCase().endsWith(ext)), {
    message: `only ${RESOURCE_EXTENSIONS.join(", ")} files`,
  })
  .refine((name) => name !== "links.md", { message: "links.md is reserved" });
export const resourceUploadSchema = z.object({
  name: resourceNameSchema,
  /** The file, base64. */
  data: z
    .string()
    .max(Math.ceil((RESOURCE_MAX_BYTES * 4) / 3) + 4)
    .regex(/^[A-Za-z0-9+/]*={0,2}$/),
});
