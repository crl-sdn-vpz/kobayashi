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
});
