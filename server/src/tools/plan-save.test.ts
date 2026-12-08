import assert from "node:assert/strict";
import { test } from "node:test";
import type { Briefing, PlannedRound } from "@kobayashi/protocol";
import { warmupProblem } from "./plan-save.ts";

const briefing: Briefing = { role: "Backend Engineer", seniority: "mid", topics: ["python"] };
const round = (minutes: number): PlannedRound => ({
  type: "questionnaire",
  title: "Python",
  minutes,
  focus: "Python basics",
  signals: [{ id: "basics", description: "Knows the basics", mustHave: true }],
});

test("a warm-up plan is one round of at most 15 minutes", () => {
  const warmup = { ...briefing, warmup: true };
  assert.equal(warmupProblem(warmup, [round(15)]), null);
  assert.match(warmupProblem(warmup, [round(20)]) ?? "", /quick warm-up/);
  assert.match(warmupProblem(warmup, [round(10), round(10)]) ?? "", /exactly one round/);
});

test("other briefings may plan anything", () => {
  assert.equal(warmupProblem(briefing, [round(60), round(45)]), null);
  assert.equal(warmupProblem(null, [round(60)]), null);
});
