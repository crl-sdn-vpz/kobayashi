import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PlannedRound, StoredEvent, VerdictInput } from "@kobayashi/protocol";
import { checkVerdict } from "./verdict.ts";

const round: PlannedRound = {
  type: "questionnaire",
  title: "Backend fundamentals",
  minutes: 20,
  focus: "caching and data stores",
  signals: [
    { id: "caching", description: "Explains cache invalidation trade-offs", mustHave: true },
    { id: "indexes", description: "Knows how indexes work", mustHave: false },
  ],
};

const t = new Date().toISOString();
const events: StoredEvent[] = [
  { seq: 1, t, elapsedMs: 0, type: "round_started" },
  { seq: 2, t, elapsedMs: 10, type: "interviewer_said", text: "How would you cache this?" },
  {
    seq: 3,
    t,
    elapsedMs: 20,
    type: "answer",
    text: "I'd use write-through caching, so the cache never\nserves stale data.",
  },
];

function verdict(overrides: Partial<VerdictInput> = {}): VerdictInput {
  return {
    verdict: "PASS",
    signals: [
      {
        id: "caching",
        met: true,
        strongAnswer: "A strong answer covers it.",
        evidence: [{ quote: "write-through caching, so the cache never serves stale data" }],
      },
      {
        id: "indexes",
        met: false,
        strongAnswer: "A strong answer covers it.",
        evidence: [],
        note: "not probed",
      },
    ],
    summary: "Solid on caching.",
    practiceAdvice: ["Review B-tree indexes."],
    endedBy: "interviewer",
    ...overrides,
  };
}

describe("checkVerdict", () => {
  it("accepts a consistent verdict, ignoring case and whitespace in quotes", () => {
    assert.deepEqual(checkVerdict(round, events, verdict()), []);
  });

  it("accepts quotes that skip words with an ellipsis", () => {
    const v = verdict();
    v.signals[0] = {
      id: "caching",
      met: true,
      strongAnswer: "A strong answer covers it.",
      evidence: [{ quote: "I'd use write-through … never serves stale data" }],
    };
    assert.deepEqual(checkVerdict(round, events, v), []);
  });

  it("rejects quotes that the candidate never said", () => {
    const v = verdict();
    v.signals[0] = {
      id: "caching",
      met: true,
      strongAnswer: "A strong answer covers it.",
      evidence: [{ quote: "I would use a CDN" }],
    };
    assert.match(checkVerdict(round, events, v).join(), /quote not found/);
  });

  it("does not take quotes from the interviewer's lines", () => {
    const v = verdict();
    v.signals[0] = {
      id: "caching",
      met: true,
      strongAnswer: "A strong answer covers it.",
      evidence: [{ quote: "How would you cache this" }],
    };
    assert.match(checkVerdict(round, events, v).join(), /quote not found/);
  });

  it("takes quotes from checkpoint explanations and the candidate's code", () => {
    const coding: StoredEvent[] = [
      {
        seq: 1,
        t,
        elapsedMs: 0,
        type: "checkpoint",
        text: "I drop old timestamps first.",
        code: "q.popleft()",
      },
      {
        seq: 2,
        t,
        elapsedMs: 9,
        type: "final_code",
        code: "if len(q) >= self.limit:\n    return False",
      },
      {
        seq: 3,
        t,
        elapsedMs: 10,
        type: "final_project",
        files: [{ path: "src/App.tsx", content: "const controller = new AbortController();" }],
      },
    ];
    for (const quote of [
      "drop old timestamps",
      "q.popleft()",
      "return False",
      "new AbortController()",
    ]) {
      const base = verdict();
      const v = {
        ...base,
        signals: base.signals.map((x) =>
          x.id === "caching" ? { ...x, evidence: [{ quote }] } : x,
        ),
      };
      assert.deepEqual(checkVerdict(round, coding, v), [], quote);
    }
  });

  it("requires REJECTED when a must-have is unmet", () => {
    const v = verdict();
    v.signals[0] = {
      id: "caching",
      met: false,
      strongAnswer: "A strong answer covers it.",
      evidence: [],
    };
    assert.match(
      checkVerdict(round, events, v).join(),
      /must be REJECTED: unmet must-have signals caching/,
    );
    assert.deepEqual(checkVerdict(round, events, { ...v, verdict: "REJECTED" }), []);
  });

  it("requires PASS when every must-have is met, even with unmet nice-to-haves", () => {
    assert.match(
      checkVerdict(round, events, verdict({ verdict: "REJECTED" })).join(),
      /must be PASS/,
    );
  });

  it("requires a result for every planned signal and evidence for met ones", () => {
    const missing = checkVerdict(
      round,
      events,
      verdict({
        signals: [
          { id: "caching", met: true, strongAnswer: "A strong answer covers it.", evidence: [] },
        ],
      }),
    );
    assert.deepEqual(missing, [
      'signal "caching" is met but has no evidence',
      'signal "indexes" has no result',
    ]);
  });

  it("flags unknown and duplicate signals", () => {
    const v = verdict();
    v.signals.push(
      { id: "caching", met: false, strongAnswer: "A strong answer covers it.", evidence: [] },
      { id: "vibes", met: true, strongAnswer: "A strong answer covers it.", evidence: [] },
    );
    const problems = checkVerdict(round, events, v);
    assert.ok(problems.includes('signal "caching" is listed twice'));
    assert.ok(problems.includes('unknown signal "vibes"'));
  });
});
