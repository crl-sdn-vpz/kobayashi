import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { type Plan, planSchema } from "@kobayashi/protocol";
import { SessionStore } from "./session-store.ts";

const home = mkdtempSync(join(tmpdir(), "kobayashi-store-"));
after(() => rmSync(home, { recursive: true, force: true }));

const fixedNow = () => new Date("2026-12-08T10:00:00.000Z");
const store = new SessionStore(home, fixedNow);

const plan: Plan = {
  status: "accepted",
  rounds: [
    {
      type: "questionnaire",
      title: "Fundamentals",
      minutes: 20,
      focus: "HTTP and caching",
      signals: [{ id: "http", description: "Explains HTTP caching headers", mustHave: true }],
    },
  ],
};

describe("SessionStore", () => {
  it("never gives two sessions the same id", () => {
    const suffixes = ["beef", "beef", "cafe"];
    const sameDay = new SessionStore(home, fixedNow, () => suffixes.shift() ?? "0000");
    const briefing = { role: "Data Engineer", seniority: "mid" };
    const first = sameDay.create(briefing);
    const second = sameDay.create(briefing);
    assert.equal(first.id, "2026-12-08-data-engineer-beef");
    assert.equal(second.id, "2026-12-08-data-engineer-cafe");
    assert.equal(sameDay.session(first.id).id, first.id);
  });

  it("creates a session with its briefing and links", () => {
    const s = store.create({
      role: "Backend Engineer",
      seniority: "senior",
      company: "Acme Corp",
      topics: ["caching", "queues"],
      links: [{ title: "Acme blog", url: "https://example.com/blog" }],
    });
    assert.match(s.id, /^2026-12-08-acme-corp-[0-9a-f]{4}$/);
    assert.equal(s.status, "briefed");
    const briefing = store.readText(s.id, "briefing.md") ?? "";
    assert.match(briefing, /ROLE: Backend Engineer/);
    assert.match(briefing, /- caching/);
    assert.match(
      readFileSync(join(home, "sessions", s.id, "resources", "links.md"), "utf8"),
      /\[Acme blog\]/,
    );
    assert.ok(store.list().some((x) => x.id === s.id));
    assert.equal(store.briefing(s.id)?.company, "Acme Corp");
  });

  it("refuses ids that could escape the sessions folder", () => {
    assert.throws(() => store.session("../etc"), /not a Kobayashi session id/);
    assert.throws(() => store.session("nope-0000"), /no session/);
  });

  it("saves research with its sources", () => {
    const s = store.create({ role: "SRE", seniority: "mid", topics: ["on-call"] });
    store.saveResearch(s.id, "# Research\n\nThree rounds [reported].", [
      { url: "https://example.com/r" },
    ]);
    assert.match(
      store.readText(s.id, "research.md") ?? "",
      /## Sources\n\n- https:\/\/example.com\/r/,
    );
  });

  it("starts a session over from another, reusing research only for the same company", () => {
    const original = store.create({
      role: "SRE",
      seniority: "mid",
      company: "Acme",
      topics: ["k8s"],
    });
    store.saveResearch(original.id, "Acme runs three rounds.", []);
    const again = store.create(
      { role: "SRE", seniority: "senior", company: "Acme", topics: ["k8s"] },
      original.id,
    );
    assert.equal(again.copiedFrom, original.id);
    assert.match(store.readText(again.id, "research.md") ?? "", /Acme runs three rounds/);
    const elsewhere = store.create(
      { role: "SRE", seniority: "mid", company: "Globex", topics: ["k8s"] },
      original.id,
    );
    assert.equal(store.readText(elsewhere.id, "research.md"), null);
    assert.throws(
      () =>
        store.create({ role: "SRE", seniority: "mid", topics: ["k8s"] }, "2026-01-01-nope-0000"),
      /no session|not found|does not exist/i,
    );
  });

  it("copies a session to practise again, with its plan accepted and earlier questions", () => {
    const original = store.create({ role: "SRE", seniority: "mid", topics: ["k8s"] });
    assert.throws(() => store.practiceCopy(original.id, true), /no plan/);
    store.savePlan(original.id, { ...plan, status: "proposed" });
    store.appendEvent(original.id, 1, { type: "round_started", elapsedMs: 0 });
    store.appendEvent(original.id, 1, {
      type: "interviewer_said",
      kind: "question",
      text: "Q1?",
      elapsedMs: 1,
    });
    store.appendEvent(original.id, 1, {
      type: "interviewer_said",
      kind: "follow_up",
      text: "Why?",
      elapsedMs: 2,
    });
    store.appendEvent(original.id, 1, {
      type: "interviewer_said",
      kind: "question",
      text: "Q2?",
      elapsedMs: 3,
    });
    const copy = store.practiceCopy(original.id, true);
    assert.equal(copy.copiedFrom, original.id);
    assert.equal(copy.repeatQuestions, true);
    assert.equal(store.plan(copy.id)?.status, "accepted");
    assert.deepEqual(store.roundStates(copy.id), ["not_started"]);
    assert.deepEqual(store.previousQuestions(copy.id, 1), ["Q1?", "Q2?"]);
    // A copy of the copy finds the questions two levels up.
    const again = store.practiceCopy(copy.id, true);
    assert.deepEqual(store.previousQuestions(again.id, 1), ["Q1?", "Q2?"]);
    assert.equal(store.practiceCopy(original.id, false).repeatQuestions, false);
  });

  it("drops a stack from the rounds not started yet when the user skips its kit", () => {
    const s = store.create({ role: "Frontend", seniority: "mid" });
    const [first] = plan.rounds;
    assert.ok(first);
    const coding = { ...first, type: "coding" as const, stack: "react" as const };
    store.savePlan(s.id, { ...plan, rounds: [coding, first, coding] });
    store.appendEvent(s.id, 1, { type: "round_started", elapsedMs: 0 });
    assert.deepEqual(store.dropStack(s.id, "react"), [3]);
    assert.deepEqual(
      store.plan(s.id)?.rounds.map((r) => r.stack),
      ["react", undefined, undefined],
    );
    assert.deepEqual(store.dropStack(s.id, "python"), []);
  });

  it("tracks round state, appends events in order and locks the plan once a round starts", () => {
    const s = store.create({ role: "SRE", seniority: "mid", topics: ["on-call"] });
    store.savePlan(s.id, plan);
    assert.equal(store.session(s.id).status, "planned");
    assert.deepEqual(store.roundStates(s.id), ["not_started"]);
    store.appendEvent(s.id, 1, { type: "round_started", elapsedMs: 0 });
    store.appendEvent(s.id, 1, { type: "answer", elapsedMs: 1200, text: "hi" });
    assert.deepEqual(
      store.events(s.id, 1).map((e) => [e.seq, e.type]),
      [
        [1, "round_started"],
        [2, "answer"],
      ],
    );
    assert.deepEqual(store.roundStates(s.id), ["started"]);
    assert.throws(() => store.savePlan(s.id, plan), /plan is locked/);
    const verdict = {
      round: 1,
      type: "questionnaire" as const,
      title: "Fundamentals",
      verdict: "PASS" as const,
      endedBy: "interviewer" as const,
      plannedMinutes: 20,
      elapsedSeconds: 600,
      decidedAt: new Date().toISOString(),
      signals: [],
      summary: "ok",
      practiceAdvice: ["more"],
    };
    store.saveVerdict(s.id, 1, verdict);
    assert.deepEqual(store.roundStates(s.id), ["done"]);
    assert.throws(() => store.saveVerdict(s.id, 1, verdict), /already has a verdict/);
    assert.ok(existsSync(join(store.roundDir(s.id, 1), "verdict.json")));
  });
});

it("keeps a proposed plan in 'briefed' until the user accepts it", () => {
  const s = store.create({ role: "SRE", seniority: "mid", topics: ["on-call"] });
  store.savePlan(s.id, { ...plan, status: "proposed" });
  assert.equal(store.session(s.id).status, "briefed");
  store.acceptPlan(s.id);
  assert.equal(store.plan(s.id)?.status, "accepted");
  assert.equal(store.session(s.id).status, "planned");
});

it("reads M1 plans without a status as accepted", () => {
  assert.equal(planSchema.parse({ rounds: plan.rounds }).status, "accepted");
});

describe("planSchema", () => {
  it("needs a must-have signal and unique signal ids in every round", () => {
    const round = plan.rounds[0];
    assert.ok(round);
    const noMustHave = {
      rounds: [{ ...round, signals: [{ id: "a", description: "x", mustHave: false }] }],
    };
    assert.equal(planSchema.safeParse(noMustHave).success, false);
    const dup = {
      rounds: [
        {
          ...round,
          signals: [
            { id: "a", description: "x", mustHave: true },
            { id: "a", description: "y", mustHave: false },
          ],
        },
      ],
    };
    assert.equal(planSchema.safeParse(dup).success, false);
  });

  it("keeps study material, prep notes and earlier problems across copies", () => {
    const original = store.create({
      role: "Backend Engineer",
      seniority: "senior",
      topics: ["APIs"],
    });
    store.saveResource(original.id, "prep guide.pdf", Buffer.from("%PDF-1.4"));
    store.savePlan(original.id, plan);
    store.savePrep(original.id, 1, { tips: ["Clarify inputs first."], resources: [] });
    assert.deepEqual(store.prep(original.id, 1)?.tips, ["Clarify inputs first."]);
    assert.throws(
      () => store.savePrep(original.id, 2, { tips: ["x"], resources: [] }),
      /no planned round 2/,
    );
    store.appendEvent(original.id, 1, {
      type: "problem_set",
      elapsedMs: 0,
      problem: { title: "Rate limiter" },
    });
    store.saveArtifact(original.id, 1, "artifact.py", "print(1)");
    assert.equal(
      readFileSync(join(store.roundDir(original.id, 1), "artifact.py"), "utf8"),
      "print(1)",
    );

    const copy = store.practiceCopy(original.id, false);
    assert.deepEqual(store.resources(copy.id), ["prep guide.pdf"]);
    assert.deepEqual(store.previousProblems(copy.id, 1), ["Rate limiter"]);
    assert.equal(store.prep(copy.id, 1), null);
  });
});
