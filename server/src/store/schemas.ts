import * as z from "zod/v4";

export const SESSION_ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
export const sessionIdSchema = z.string().regex(SESSION_ID, "not a Kobayashi session id");

export const ROUND_TYPES = [
  "questionnaire",
  "coding",
  "whiteboard",
  "behavioural",
  "assessment",
] as const;

export const linkSchema = z.object({
  title: z.string().min(1).optional(),
  url: z.url(),
});

export const briefingSchema = z
  .object({
    role: z.string().min(1).describe("Role title, e.g. 'Backend Engineer'"),
    seniority: z.string().min(1).describe("e.g. 'junior', 'mid', 'senior', 'staff'"),
    company: z.string().min(1).optional().describe("Target company, if any"),
    jobDescription: z.string().min(1).optional(),
    topics: z
      .array(z.string().min(1))
      .optional()
      .describe("Topics to cover when there is no job description"),
    knownQuestions: z.array(z.string().min(1)).optional(),
    notes: z.string().min(1).optional(),
    links: z
      .array(linkSchema)
      .optional()
      .describe("Study material or reference links the user gave"),
  })
  .refine((b) => b.jobDescription !== undefined || (b.topics?.length ?? 0) > 0, {
    message: "give a jobDescription or at least one topic",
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
  })
  .refine((r) => r.signals.some((s) => s.mustHave), {
    message: "each round needs at least one must-have signal",
  })
  .refine((r) => new Set(r.signals.map((s) => s.id)).size === r.signals.length, {
    message: "signal ids must be unique within a round",
  });
export type PlannedRound = z.infer<typeof plannedRoundSchema>;

export const planSchema = z.object({ rounds: z.array(plannedRoundSchema).min(1) });
export type Plan = z.infer<typeof planSchema>;

export const evidenceSchema = z.object({
  quote: z
    .string()
    .min(1)
    .describe("Verbatim words from one of the candidate's answers in this round"),
  note: z.string().min(1).optional().describe("Why this quote supports the result"),
});

export const signalResultSchema = z.object({
  id: z.string(),
  met: z.boolean(),
  evidence: z.array(evidenceSchema),
  note: z.string().min(1).optional().describe("e.g. 'not probed: ran out of time'"),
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
