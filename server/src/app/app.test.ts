import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import type { Plan, ServerMessage } from "@kobayashi/protocol";
import { Kits } from "../challenge/kits.ts";
import { PRESETS_DIR } from "../config.ts";
import { ActiveRounds } from "../engine/active-rounds.ts";
import { FakeClock } from "../engine/fake-clock.ts";
import { Inbox } from "../engine/inbox.ts";
import { RoundRun } from "../engine/round-run.ts";
import { loadPresets } from "../presets.ts";
import { SessionStore } from "../store/session-store.ts";
import { paceStats } from "../tools/round-end.ts";
import { App } from "./app.ts";

const home = mkdtempSync(join(tmpdir(), "kobayashi-app-"));
after(() => rmSync(home, { recursive: true, force: true }));

const plan: Plan = {
  status: "proposed",
  source: "generic",
  basis: "Generic senior backend loop.",
  rounds: [
    {
      type: "questionnaire",
      title: "Fundamentals",
      minutes: 10,
      focus: "caching",
      signals: [{ id: "caching", description: "cache invalidation", mustHave: true }],
      vocabulary: ["Redis"],
    },
    {
      type: "coding",
      title: "Pairing",
      minutes: 45,
      focus: "rate limiter",
      signals: [{ id: "works", description: "working code", mustHave: true }],
    },
    {
      type: "behavioural",
      title: "Design",
      minutes: 60,
      focus: "notifications",
      signals: [{ id: "scale", description: "scales", mustHave: true }],
    },
  ],
};

function setup() {
  const clock = new FakeClock();
  const store = new SessionStore(home);
  const rounds = new ActiveRounds();
  const inbox = new Inbox(clock);
  const sent: ServerMessage[] = [];
  const app = new App({ store, rounds, inbox, broadcast: (m) => sent.push(m) });
  const next = () => inbox.listen(new AbortController().signal);
  const submit = () => {
    app.handle({
      type: "briefing_submit",
      briefing: { role: "Backend Engineer", seniority: "senior", topics: ["caching"] },
    });
    const id = app.focusedSession();
    assert.ok(id);
    return id;
  };
  return { clock, store, rounds, inbox, app, sent, next, submit };
}

describe("App", () => {
  it("creates a session from the briefing form, shows its plan view and tells the model", async () => {
    const { app, sent, next, submit } = setup();
    const id = submit();
    assert.deepEqual(await next(), {
      type: "briefing_submitted",
      sessionId: id,
      researchCopied: false,
    });
    const state = app.state();
    assert.equal(state.current?.session.id, id);
    assert.equal(state.view.name, "plan");
    assert.equal(state.current?.briefing?.role, "Backend Engineer");
    assert.equal(sent.at(-1)?.type, "state");
  });

  it("accepts a proposed plan and only then allows runnable rounds to be requested", async () => {
    const { app, store, next, submit } = setup();
    const id = submit();
    await next();
    store.savePlan(id, plan);
    assert.throws(
      () => app.handle({ type: "round_request", sessionId: id, round: 1 }),
      /accept the plan/,
    );
    app.handle({ type: "plan_change", sessionId: id, request: "make it 20 minutes" });
    assert.deepEqual(await next(), {
      type: "plan_change_requested",
      sessionId: id,
      request: "make it 20 minutes",
    });
    app.handle({ type: "plan_accept", sessionId: id });
    assert.equal((await next()).type, "plan_accepted");
    assert.throws(
      () => app.handle({ type: "plan_change", sessionId: id, request: "x" }),
      /only a proposed plan/,
    );
    assert.throws(
      () => app.handle({ type: "round_request", sessionId: id, round: 3 }),
      /behavioural rounds are not available/,
    );
    assert.throws(
      () => app.handle({ type: "round_request", sessionId: id, round: 4 }),
      /no round 4/,
    );
    app.handle({ type: "round_request", sessionId: id, round: 1 });
    assert.deepEqual(await next(), { type: "round_start_requested", sessionId: id, round: 1 });
  });

  it("routes spoken answers and the end button to the running round, and shows its transcript", async () => {
    const { app, store, rounds, clock, submit } = setup();
    assert.throws(() => app.handle({ type: "end_round" }), /no round is running/);
    const id = submit();
    store.savePlan(id, { ...plan, status: "accepted" });
    const run = new RoundRun(
      {
        clock,
        durationMs: 10 * 60_000,
        log: (event, elapsedMs) => store.appendEvent(id, 1, { ...event, elapsedMs }),
      },
      "questionnaire",
      10,
    );
    rounds.start({ sessionId: id, round: 1, run });
    run.say("How do you cache?", "question");
    await clock.advance(30_000);
    app.handle({
      type: "answer",
      text: "reddish cash in front of postgres",
      alternatives: [{ text: "Redis cache in front of Postgres", confidence: 0.4 }],
      speakingMs: 4000,
    });
    const answer = await run.listen(new AbortController().signal);
    assert.equal(answer.type, "answer");
    assert.ok(
      answer.type === "answer" && answer.source === "speech" && answer.alternatives.length === 1,
    );
    const active = app.state().current?.active;
    assert.equal(active?.questions, 1);
    assert.deepEqual(active?.vocabulary, ["Redis"]);
    assert.deepEqual(
      active?.transcript.map((t) => [t.speaker, t.elapsedMs, t.speakingMs]),
      [
        ["interviewer", 0, undefined],
        ["candidate", 30_000, 4000],
      ],
    );
    app.handle({ type: "end_round" });
    assert.equal((await run.listen(new AbortController().signal)).type, "ended_by_user");
  });

  it("reports listening while a listen call waits and counts turns handed to Claude", async () => {
    const { app, inbox, submit } = setup();
    const pending = app.whileListening(() => inbox.listen(new AbortController().signal));
    assert.equal(app.state().modelState, "listening");
    assert.equal(app.state().claudeTurns, 0);
    submit();
    await pending;
    assert.equal(app.state().modelState, "working");
    assert.equal(app.state().claudeTurns, 1);
  });

  it("ends the session from the page, and shows Claude stopped until it listens again", async () => {
    const { app, rounds, inbox, clock, store, submit } = setup();
    const id = submit();
    await inbox.listen(new AbortController().signal);
    app.handle({ type: "end_session" });
    const result = await app.whileListening(() => inbox.listen(new AbortController().signal));
    assert.deepEqual(result, { type: "session_ended" });
    assert.equal(app.state().modelState, "stopped");
    store.savePlan(id, { ...plan, status: "accepted" });
    const run = new RoundRun(
      {
        clock,
        durationMs: 60_000,
        log: (e, t) => store.appendEvent(id, 1, { ...e, elapsedMs: t }),
      },
      "questionnaire",
      1,
    );
    rounds.start({ sessionId: id, round: 1, run });
    assert.throws(() => app.handle({ type: "end_session" }), /end the round/);
  });

  it("starts a session from a preset, accepted, and keeps its script from the page", async () => {
    const presets = loadPresets(PRESETS_DIR);
    const preset = presets.find((p) => p.rounds[0]?.script);
    assert.ok(preset);
    const store = new SessionStore(home);
    const inbox = new Inbox(new FakeClock());
    const app = new App({ store, rounds: new ActiveRounds(), inbox, broadcast: () => {}, presets });
    assert.equal(app.state().presets.length, presets.length);
    app.handle({ type: "preset_use", presetId: preset.id, pace: "realistic" });
    const id = app.focusedSession() ?? "";
    assert.deepEqual(await inbox.listen(new AbortController().signal), {
      type: "plan_accepted",
      sessionId: id,
    });
    assert.equal(store.plan(id)?.rounds[0]?.script?.length, preset.rounds[0]?.script?.length);
    assert.deepEqual(store.plan(id)?.preset, { id: preset.id, version: preset.version });
    const page = app.state().current?.plan;
    assert.equal(page?.status, "accepted");
    assert.ok(!JSON.stringify(page).includes("notes"));
    assert.throws(
      () => app.handle({ type: "preset_use", presetId: "nope", pace: "relaxed" }),
      /no preset/,
    );
  });

  it("archives and restores a session without waking Claude", () => {
    const { app, submit } = setup();
    const id = submit();
    const summary = () => app.state().sessions.find((x) => x.id === id);
    assert.equal(summary()?.archived, false);
    assert.equal(summary()?.lastVerdict, null);
    app.handle({ type: "archive_session", sessionId: id, archived: true });
    assert.equal(summary()?.archived, true);
    app.handle({ type: "archive_session", sessionId: id, archived: false });
    assert.equal(summary()?.archived, false);
  });

  it("shows a requested round as starting, and practises again without Claude", async () => {
    const { app, store, inbox, submit } = setup();
    const id = submit();
    await inbox.listen(new AbortController().signal);
    store.savePlan(id, { ...plan, status: "accepted" });
    app.handle({ type: "round_request", sessionId: id, round: 1 });
    assert.equal(app.state().current?.startingRound, 1);
    assert.throws(
      () => app.handle({ type: "round_request", sessionId: id, round: 1 }),
      /already starting/,
    );
    assert.equal((await inbox.listen(new AbortController().signal)).type, "round_start_requested");
    app.show("round", id, 1);
    assert.equal(app.state().current?.startingRound, null);

    app.handle({ type: "practise_again", sessionId: id, questions: "new", round: 1 });
    const copyId = app.state().current?.session.id ?? "";
    assert.notEqual(copyId, id);
    assert.equal(app.state().current?.startingRound, 1);
    assert.deepEqual(await inbox.listen(new AbortController().signal), {
      type: "round_start_requested",
      sessionId: copyId,
      round: 1,
    });
  });

  it("keeps the editor's code and shows checkpoints in the transcript", async () => {
    const { app, rounds, clock, store, submit } = setup();
    const id = submit();
    store.savePlan(id, { ...plan, status: "accepted" });
    const run = new RoundRun(
      {
        clock,
        durationMs: 45 * 60_000,
        log: (e, t) => store.appendEvent(id, 2, { ...e, elapsedMs: t }),
        coding: {
          problem: { title: "Limiter", statement: "Limit.", requirements: [], language: "go" },
          nudgeAfterMs: 600_000,
          quietAfterMs: 240_000,
        },
      },
      "coding",
      45,
    );
    rounds.start({ sessionId: id, round: 2, run });
    app.handle({ type: "code_update", code: "package main", language: "go", autocomplete: false });
    assert.equal(app.state().current?.active?.coding?.code, "package main");
    app.handle({
      type: "checkpoint",
      text: "This is the package line.",
      alternatives: [],
      speakingMs: 2000,
      code: "package main\n",
      language: "go",
      selection: { startLine: 1, endLine: 1 },
      autocomplete: false,
    });
    const active = app.state().current?.active;
    assert.equal(active?.coding?.checkpoints, 1);
    assert.deepEqual(active?.transcript.at(-1)?.checkpoint, { startLine: 1, endLine: 1 });
    assert.equal((await run.listen(new AbortController().signal)).type, "checkpoint");
  });

  it("records a missed start and how fast answers started", async () => {
    const { app, rounds, clock, store, submit } = setup();
    const id = submit();
    store.savePlan(id, { ...plan, status: "accepted" });
    const run = new RoundRun(
      {
        clock,
        durationMs: 60_000,
        log: (e, t) => store.appendEvent(id, 1, { ...e, elapsedMs: t }),
      },
      "questionnaire",
      1,
    );
    rounds.start({ sessionId: id, round: 1, run });
    run.say("Why?", "question");
    app.handle({ type: "no_start", afterMs: 5_000 });
    app.handle({
      type: "answer",
      text: "Because.",
      alternatives: [],
      speakingMs: 900,
      startDelayMs: 1_200,
    });
    const transcript = app.state().current?.active?.transcript ?? [];
    assert.deepEqual(
      transcript.map((t) => [t.speaker, t.startDelayMs]),
      [
        ["interviewer", undefined],
        ["note", undefined],
        ["candidate", 1_200],
      ],
    );
    assert.deepEqual(paceStats("realistic", store.events(id, 1)), {
      pace: "realistic",
      answersTimed: 1,
      medianStartMs: 1_200,
      missedStarts: 1,
    });
  });

  it("saves uploads, reports integrity and takes a self-declaration after the verdict", async () => {
    const { app, store, rounds, clock } = setup();
    app.handle({
      type: "briefing_submit",
      briefing: { role: "Backend Engineer", seniority: "senior", topics: ["caching"] },
      resources: [{ name: "guide.md", data: Buffer.from("# Guide").toString("base64") }],
    });
    const id = app.focusedSession() ?? "";
    assert.deepEqual(app.state().current?.resources, ["guide.md"]);
    store.savePlan(id, { ...plan, status: "accepted" });
    const run = new RoundRun(
      {
        clock,
        durationMs: 60_000,
        log: (e, t) => store.appendEvent(id, 1, { ...e, elapsedMs: t }),
      },
      "questionnaire",
      1,
    );
    rounds.start({ sessionId: id, round: 1, run });
    app.handle({ type: "focus", away: true });
    await clock.advance(5_000);
    app.handle({ type: "focus", away: false });
    run.end("PASS", "interviewer");
    rounds.clear();
    app.handle({ type: "focus", away: true }); // after the round: ignored
    app.handle({ type: "self_declare", sessionId: id, round: 1, noHelp: true });
    const integrity = app.state().current?.rounds[0]?.integrity;
    assert.equal(integrity?.focusLosses, 1);
    assert.equal(integrity?.awayMs, 5_000);
    assert.equal(integrity?.selfDeclared, true);
    assert.throws(
      () => app.handle({ type: "self_declare", sessionId: id, round: 2, noHelp: true }),
      /has not started/,
    );
  });

  it("installs a stack's kit or drops the stack, only from the page", async () => {
    const shipped = join(home, "shipped-kits");
    for (const [kit, manifest] of [
      ["shared", { requires: "node_modules/esbuild/package.json" }],
      ["react", { requires: "node_modules/jsdom/package.json", approxMb: 61 }],
      ["typescript", {}],
      ["express", {}],
      ["python", { requires: ".venv/bin/python" }],
    ] as const) {
      mkdirSync(join(shipped, kit), { recursive: true });
      writeFileSync(join(shipped, kit, "kit.json"), JSON.stringify(manifest));
      writeFileSync(join(shipped, kit, "package-lock.json"), "{}");
    }
    const installed: string[] = [];
    const kits = new Kits({
      bundledDir: shipped,
      home,
      installer: async (_command, _args, cwd) => {
        const name = cwd.split("/").pop() ?? "";
        installed.push(name);
        const pkg = join(cwd, "node_modules", name === "shared" ? "esbuild" : "jsdom");
        mkdirSync(pkg, { recursive: true });
        writeFileSync(join(pkg, "package.json"), "{}");
      },
    });
    const store = new SessionStore(home);
    const inbox = new Inbox(new FakeClock());
    const app = new App({ store, rounds: new ActiveRounds(), inbox, broadcast: () => {}, kits });
    const next = () => inbox.listen(new AbortController().signal);
    const withReact: Plan = {
      ...plan,
      status: "accepted",
      rounds: plan.rounds.map((r) => (r.type === "coding" ? { ...r, stack: "react" } : r)),
    };

    const skipping = store.create({ role: "Frontend", seniority: "mid", topics: ["React"] });
    store.savePlan(skipping.id, withReact);
    assert.equal(app.state().kits.find((k) => k.stack === "react")?.state, "missing");
    assert.throws(
      () => app.handle({ type: "round_request", sessionId: skipping.id, round: 2 }),
      /react kit is not installed: install it or run the round without it/,
    );
    app.handle({ type: "kit_skip", sessionId: skipping.id, stack: "react" });
    assert.deepEqual(await next(), {
      type: "kit_skipped",
      sessionId: skipping.id,
      stack: "react",
      rounds: [2],
    });
    assert.equal(store.plan(skipping.id)?.rounds[1]?.stack, undefined);
    assert.deepEqual(installed, []);

    app.handle({ type: "kit_install", stack: "react" });
    assert.equal(app.state().kits.find((k) => k.stack === "react")?.state, "installing");
    assert.deepEqual(await next(), { type: "kit_installed", stack: "react" });
    assert.deepEqual(installed, ["shared", "react"]);
    assert.equal(app.state().kits.find((k) => k.stack === "react")?.state, "ready");
  });
});
