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

/** Stacks a coding round's problem can be written for, so its code runs (docs/adr/0004). */
export const CHALLENGE_STACKS = ["react", "typescript", "express", "python"] as const;
export type ChallengeStack = (typeof CHALLENGE_STACKS)[number];
/**
 * What Run does in each stack (build the app into the live preview, or run the scratch file and
 * show what it prints) and the file it starts from.
 */
export const STACKS: Record<ChallengeStack, { run: "preview" | "script"; entry: string }> = {
  react: { run: "preview", entry: "src/main.tsx" },
  typescript: { run: "script", entry: "src/main.ts" },
  express: { run: "script", entry: "src/main.ts" },
  python: { run: "script", entry: "src/main.py" },
};
/** The editor language of a project file. */
export const languageOfPath = (path: string): CodeLanguage =>
  path.endsWith(".py") ? "python" : "typescript";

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

/** A quick warm-up is one round of at most this many minutes. */
export const WARMUP_MAX_MINUTES = 15;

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
    warmup: z
      .boolean()
      .optional()
      .describe(
        `Quick warm-up: plan exactly one round of at most ${WARMUP_MAX_MINUTES} minutes on the topics, with no company research`,
      ),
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
  /** Hidden from the home page's list until the user restores it. */
  archived: z.boolean().default(false),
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

export const scriptQuestionSchema = z.object({
  question: z.string().trim().min(1).describe("A main question, said as written"),
  notes: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("What a good answer covers: for the interviewer only, never said or shown"),
});

export const plannedRoundSchema = z
  .object({
    type: z.enum(ROUND_TYPES),
    title: z.string().min(1),
    minutes: z.number().int().min(5).max(180),
    focus: z.string().min(1).describe("What the round covers"),
    signals: z.array(signalSchema).min(1),
    problemSeed: z.string().min(1).optional().describe("Problem or question theme to start from"),
    stack: z
      .enum(CHALLENGE_STACKS)
      .optional()
      .describe(
        "Coding rounds only: the stack of a runnable problem, written with challenge_save once the plan is accepted. Omit for a reading-only coding round",
      ),
    vocabulary: z
      .array(z.string().min(1))
      .max(50)
      .optional()
      .describe("Technical terms the candidate is likely to say; biases speech recognition"),
    script: z
      .array(scriptQuestionSchema)
      .min(1)
      .max(20)
      .optional()
      .describe(
        "Preset rounds: the main questions, asked in order as written; follow-ups are free, other main questions are not (docs/adr/0005)",
      ),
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
  /** Set when the plan came from a preset (docs/adr/0005). */
  preset: z.object({ id: z.string(), version: z.number().int().min(1) }).optional(),
});
export type Plan = z.infer<typeof planSchema>;

/** A loop someone designed ahead: a folder in presets/ (docs/adr/0005). */
export const presetSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "kebab-case id"),
  version: z.number().int().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  author: z.object({
    kind: z.enum(["human", "ai"]),
    name: z.string().min(1),
    /** When a person last read it through; null: not checked yet. */
    checked: z.iso.date().nullable(),
  }),
  tags: z.array(z.string().min(1)).default([]),
  role: z.string().min(1),
  seniority: z.string().min(1),
  rounds: z.array(plannedRoundSchema).min(1),
});
export type Preset = z.infer<typeof presetSchema>;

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
  /** Runnable coding rounds: visible test runs, and runs of the code (preview or script). */
  testRuns: number;
  codeRuns: number;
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

/**
 * A runnable coding problem (docs/adr/0004): starting files over the stack's base project, tests
 * and a reference solution. Saved in rounds/<n>/challenge/ once the server's checks pass.
 */
export const CHALLENGE_MAX_BYTES = 300_000;
export const CHALLENGE_SOURCE_EXTENSIONS = [".ts", ".tsx", ".css", ".json", ".py"] as const;
export const sourcePathSchema = z
  .string()
  .regex(
    /^src\/(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*$/,
    "a path under src/, e.g. src/App.tsx",
  )
  .refine((p) => CHALLENGE_SOURCE_EXTENSIONS.some((ext) => p.endsWith(ext)), {
    message: `only ${CHALLENGE_SOURCE_EXTENSIONS.join(", ")} files`,
  });
/** A file of the candidate's project. */
export const projectFileSchema = z.object({
  path: sourcePathSchema,
  content: z.string().max(50_000),
});
/** A file Claude writes for a problem: never the base project's entry point. */
export const challengeSourceFileSchema = z.object({
  path: sourcePathSchema.refine((p) => p !== "src/main.tsx", {
    message: "src/main.tsx belongs to the base project",
  }),
  content: z.string().max(50_000),
});
export const challengeTestFileSchema = z.object({
  name: z
    .string()
    .regex(
      /^(?:[A-Za-z0-9_-]+\.test\.tsx?|test_[A-Za-z0-9_]+\.py)$/,
      "a file name such as app.test.tsx, or test_app.py in Python",
    )
    .describe("Saved as tests/visible/<name> or tests/hidden/<name>"),
  content: z.string().max(50_000),
});
export const mockRouteSchema = z.object({
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).default("GET"),
  path: z
    .string()
    .regex(/^\/[A-Za-z0-9_\-/:.]*$/)
    .describe("e.g. /api/users or /api/users/:id"),
  query: z
    .record(z.string(), z.union([z.string(), z.number()]))
    .optional()
    .describe("Only requests with these query values match"),
  status: z.number().int().min(100).max(599).default(200),
  body: z.unknown().optional().describe("JSON, or a string sent as text"),
  delayMs: z.number().int().min(0).max(5000).optional(),
});
export const challengeSchema = z
  .object({
    title: z.string().min(1).max(200),
    statement: z.string().min(1).max(4000).describe("The task as the interviewer would state it"),
    requirements: z
      .array(z.string().min(1).max(500))
      .min(1)
      .max(10)
      .describe("Numbered R1, R2, … in this order; every test names the one it checks"),
    stack: z.enum(CHALLENGE_STACKS),
    files: z
      .array(challengeSourceFileSchema)
      .min(1)
      .max(20)
      .describe("Starting files laid over the base project; src/App.tsx is the entry component"),
    visibleTests: z.array(challengeTestFileSchema).min(1).max(5),
    hiddenTests: z.array(challengeTestFileSchema).min(1).max(10),
    solution: z
      .array(challengeSourceFileSchema)
      .min(1)
      .max(20)
      .describe("Files laid over the starting files that make every test pass"),
    mock: z
      .object({ routes: z.array(mockRouteSchema).max(50) })
      .optional()
      .describe("The mock HTTP API that fetch reaches in tests"),
  })
  .refine(
    (c) =>
      JSON.stringify([c.files, c.visibleTests, c.hiddenTests, c.solution, c.mock]).length <=
      CHALLENGE_MAX_BYTES,
    {
      message: `files, tests, solution and mock together must stay under ${CHALLENGE_MAX_BYTES / 1000} KB`,
    },
  );
export type Challenge = z.infer<typeof challengeSchema>;
export type ChallengeInput = z.input<typeof challengeSchema>;

/** Every test's name starts with the requirement it checks: "R2: shows Loading… first". */
export const REQUIREMENT_LABEL = /^R(\d+):\s/;

/** A runnable round's project, as the candidate edits it: at most this many files under src/. */
export const PROJECT_MAX_FILES = 30;
export const projectFilesSchema = z
  .array(projectFileSchema)
  .min(1)
  .max(PROJECT_MAX_FILES)
  .refine((files) => new Set(files.map((f) => f.path)).size === files.length, {
    message: "file paths must be unique",
  })
  .refine((files) => JSON.stringify(files).length <= CHALLENGE_MAX_BYTES, {
    message: `the project must stay under ${CHALLENGE_MAX_BYTES / 1000} KB`,
  });
export type ProjectFile = z.infer<typeof projectFileSchema>;
