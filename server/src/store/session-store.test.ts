import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { type Plan, planSchema } from "./schemas.ts";
import { SessionStore } from "./session-store.ts";

const home = mkdtempSync(join(tmpdir(), "kobayashi-store-"));
after(() => rmSync(home, { recursive: true, force: true }));

const fixedNow = () => new Date("2026-12-08T10:00:00.000Z");
const store = new SessionStore(home, fixedNow);

const plan: Plan = {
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
    store.saveVerdict(s.id, 1, { verdict: "PASS" });
    assert.deepEqual(store.roundStates(s.id), ["done"]);
    assert.throws(() => store.saveVerdict(s.id, 1, {}), /already has a verdict/);
    assert.ok(existsSync(join(store.roundDir(s.id, 1), "verdict.json")));
  });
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
