import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FakeClock, settle } from "./fake-clock.ts";
import { type RoundEventInput, RoundRun } from "./round-run.ts";

const MINUTE = 60_000;
const typed = (text: string) => ({ text, source: "text" as const, alternatives: [] });

function setup(minutes = 10) {
  const clock = new FakeClock();
  const events: { event: RoundEventInput; elapsedMs: number }[] = [];
  const run = new RoundRun(
    {
      clock,
      durationMs: minutes * MINUTE,
      log: (event, elapsedMs) => events.push({ event, elapsedMs }),
    },
    "questionnaire",
    minutes,
  );
  const types = () => events.map((e) => e.event.type);
  return { clock, run, events, types };
}

function codingSetup(minutes = 45, quietAfterMs = 60 * MINUTE) {
  const clock = new FakeClock();
  const events: RoundEventInput[] = [];
  const run = new RoundRun(
    {
      clock,
      durationMs: minutes * MINUTE,
      log: (event) => events.push(event),
      coding: {
        problem: {
          title: "Rate limiter",
          statement: "Allow N requests per window.",
          requirements: [],
          language: "python",
          starterCode: "def allow(client, now):\n    pass",
        },
        nudgeAfterMs: 10 * MINUTE,
        quietAfterMs,
      },
    },
    "coding",
    minutes,
  );
  return { clock, run, events, types: () => events.map((e) => e.type) };
}

describe("RoundRun", () => {
  it("logs the start and counts down remaining time", async () => {
    const { clock, run, types } = setup(10);
    assert.deepEqual(types(), ["round_started"]);
    assert.equal(run.remainingSeconds(), 600);
    await clock.advance(61_500);
    assert.equal(run.remainingSeconds(), 539);
  });

  it("returns a queued answer immediately with the remaining time", async () => {
    const { clock, run, types } = setup(10);
    await clock.advance(MINUTE);
    run.say("What is a hash map?", "question");
    run.submitAnswer(typed("A key-value structure."));
    const result = await run.listen(new AbortController().signal);
    assert.deepEqual(result, {
      type: "answer",
      ...typed("A key-value structure."),
      remainingSeconds: 540,
    });
    assert.deepEqual(types(), ["round_started", "interviewer_said", "answer"]);
  });

  it("wakes a waiting listen when an answer arrives", async () => {
    const { clock, run } = setup(10);
    const pending = run.listen(new AbortController().signal);
    await clock.advance(5_000);
    run.submitAnswer(typed("late thought"));
    const result = await pending;
    assert.equal(result.type, "answer");
  });

  it("keeps waiting while the candidate is silent, until the deadline", async () => {
    const { clock, run } = setup(10);
    const pending = run.listen(new AbortController().signal);
    let settled = false;
    pending.then(() => {
      settled = true;
    });
    await clock.advance(9 * MINUTE);
    await settle();
    assert.equal(settled, false);
    await clock.advance(MINUTE);
    assert.deepEqual(await pending, { type: "time_up", remainingSeconds: 0 });
  });

  it("knows when the candidate is talking, in any round, until the turn ends or goes stale", async () => {
    const { clock, run } = setup(10);
    assert.equal(run.candidateTalking(), false);
    run.setTalking(true);
    assert.equal(run.candidateTalking(), true);
    run.setTalking(true);
    await clock.advance(2 * MINUTE);
    assert.equal(run.candidateTalking(), true);
    run.setTalking(false);
    assert.equal(run.candidateTalking(), false);
    run.setTalking(true);
    await clock.advance(3 * MINUTE);
    assert.equal(run.candidateTalking(), false, "a turn the page never ended stops holding lines");
  });

  it("reports a missed start in realistic pace and logs it", async () => {
    const { run, types } = setup(10);
    run.noStart(5_000);
    assert.deepEqual(await run.listen(new AbortController().signal), {
      type: "no_start",
      afterMs: 5_000,
      remainingSeconds: 600,
    });
    assert.deepEqual(types(), ["round_started", "no_start"]);
  });

  it("returns time_up at the deadline, before still_waiting, and logs it once", async () => {
    const { clock, run, events, types } = setup(1);
    const pending = run.listen(new AbortController().signal);
    await clock.advance(MINUTE);
    assert.deepEqual(await pending, { type: "time_up", remainingSeconds: 0 });
    assert.deepEqual(await run.listen(new AbortController().signal), {
      type: "time_up",
      remainingSeconds: 0,
    });
    assert.deepEqual(types(), ["round_started", "time_up"]);
    assert.equal(events[1]?.elapsedMs, MINUTE);
  });

  it("logs time_up at the deadline even when nobody is listening", async () => {
    const { clock, types } = setup(1);
    await clock.advance(MINUTE);
    assert.deepEqual(types(), ["round_started", "time_up"]);
  });

  it("marks answers after the deadline as late but still delivers them first", async () => {
    const { clock, run, events } = setup(1);
    await clock.advance(MINUTE + 5_000);
    run.submitAnswer(typed("final words"));
    assert.deepEqual(events.at(-1)?.event, { type: "answer", late: true, ...typed("final words") });
    assert.equal((await run.listen(new AbortController().signal)).type, "answer");
    assert.equal((await run.listen(new AbortController().signal)).type, "time_up");
  });

  it("keeps the event queued when a listen call is cancelled", async () => {
    const { clock, run } = setup(10);
    const cancel = new AbortController();
    const pending = run.listen(cancel.signal);
    await clock.advance(1_000);
    cancel.abort(new Error("user-cancel"));
    await assert.rejects(pending, /user-cancel/);
    run.submitAnswer(typed("still here"));
    assert.equal((await run.listen(new AbortController().signal)).type, "answer");
  });

  it("delivers the user ending the round, after answers already queued", async () => {
    const { run, types } = setup(10);
    run.submitAnswer(typed("one more thing"));
    run.endByUser();
    assert.equal((await run.listen(new AbortController().signal)).type, "answer");
    assert.equal((await run.listen(new AbortController().signal)).type, "ended_by_user");
    assert.deepEqual(types(), ["round_started", "answer", "ended_by_user"]);
  });

  it("stops the clock when the candidate ends, ignores repeats and keeps saying ended", async () => {
    const { clock, run, types } = setup(10);
    await clock.advance(MINUTE);
    run.endByUser();
    run.endByUser();
    run.noStart(5_000);
    await clock.advance(MINUTE);
    assert.equal(run.remainingSeconds(), 540);
    assert.equal(run.isEnding(), true);
    const signal = new AbortController().signal;
    assert.deepEqual(await run.listen(signal), { type: "ended_by_user", remainingSeconds: 540 });
    assert.deepEqual(await run.listen(signal), { type: "ended_by_user", remainingSeconds: 540 });
    run.submitAnswer(typed("one last thing"));
    assert.equal((await run.listen(signal)).type, "ended_by_user");
    await clock.advance(20 * MINUTE);
    assert.deepEqual(types(), ["round_started", "ended_by_user", "answer"]);
  });

  it("stops the timer when the round ends", async () => {
    const { clock, run, types } = setup(1);
    run.end("PASS", "interviewer");
    await clock.advance(2 * MINUTE);
    assert.deepEqual(types(), ["round_started", "round_ended"]);
  });

  it("sends a checkpoint with the selected lines and the diff since the last one", async () => {
    const { run, types } = codingSetup();
    const v1 = "def allow(client, now):\n    q = hits[client]\n    return True";
    run.checkpoint(
      typed("I keep a queue per client."),
      v1,
      "python",
      { startLine: 2, endLine: 9 },
      false,
    );
    const first = await run.listen(new AbortController().signal);
    assert.equal(first.type, "checkpoint");
    assert.ok(first.type === "checkpoint");
    assert.deepEqual(first.selection, {
      startLine: 2,
      endLine: 3,
      code: "2|     q = hits[client]\n3|     return True",
    });
    assert.equal(
      first.diffSinceCheckpoint,
      "@@ -1,2 +1,3 @@\n def allow(client, now):\n-    pass\n+    q = hits[client]\n+    return True",
    );
    assert.ok("totalLines" in first && first.totalLines === 3);

    run.updateCode(`${v1}\n# done`, "python", false);
    run.checkpoint(typed("That's all."), `${v1}\n# done`, "python", null, false);
    const second = await run.listen(new AbortController().signal);
    assert.ok(second.type === "checkpoint" && second.selection === null);
    assert.equal(
      second.diffSinceCheckpoint,
      "@@ -2,2 +2,3 @@\n     q = hits[client]\n     return True\n+# done",
    );
    assert.equal(run.codingState()?.checkpoints, 2);
    assert.deepEqual(run.codeArtifact(), {
      language: "python",
      code: "1| def allow(client, now):\n2|     q = hits[client]\n3|     return True\n4| # done",
      totalLines: 4,
    });
    assert.deepEqual(types(), ["round_started", "problem_set", "checkpoint", "checkpoint"]);
  });

  it("asks for a checkpoint after ten quiet minutes, then ten minutes after the nudge", async () => {
    const { clock, run, types } = codingSetup();
    const signal = new AbortController().signal;
    let result = run.listen(signal);
    await clock.advance(10 * MINUTE);
    const nudge = await result;
    assert.equal(nudge.type, "nudge_due");
    assert.ok(nudge.type === "nudge_due" && nudge.minutesSinceCheckpoint === 10);

    result = run.listen(signal);
    await clock.advance(5 * MINUTE);
    run.checkpoint(typed("Here."), "x = 1", "python", null, false);
    assert.equal((await result).type, "checkpoint");

    result = run.listen(signal);
    await clock.advance(9 * MINUTE);
    await settle();
    run.updateCode("x = 2", "python", false);
    await clock.advance(MINUTE);
    const again = await result;
    assert.ok(
      again.type === "nudge_due" && again.diffSinceCheckpoint === "@@ -1,1 +1,1 @@\n-x = 1\n+x = 2",
    );
    assert.deepEqual(types().slice(2), ["nudge_due", "checkpoint", "nudge_due"]);
  });

  it("returns the final code once the candidate ends the round, and logs it once", async () => {
    const { run, types } = codingSetup();
    run.updateCode("print('hi')", "python", false);
    run.endByUser();
    const ended = await run.listen(new AbortController().signal);
    assert.ok(ended.type === "ended_by_user");
    assert.deepEqual(ended.finalCode?.code, "1| print('hi')");
    assert.equal((await run.listen(new AbortController().signal)).type, "ended_by_user");
    run.updateCode("changed after the end", "python", false);
    assert.equal(run.codingState()?.code, "print('hi')");
    assert.deepEqual(types().slice(2), ["ended_by_user", "final_code"]);
  });

  it("reports a quiet stretch with nobody speaking, even while the candidate types", async () => {
    const { clock, run, types } = codingSetup(45, 2 * MINUTE);
    const signal = new AbortController().signal;
    run.say("Go ahead.", "question");
    let result = run.listen(signal);
    await clock.advance(MINUTE);
    run.updateCode("x = 1", "python", false);
    await clock.advance(MINUTE);
    const quiet = await result;
    assert.ok(
      quiet.type === "quiet" &&
        quiet.quietMinutes === 2 &&
        "totalLines" in quiet &&
        quiet.totalLines === 1,
    );

    // Holding the talk key is not quiet, however long it lasts; the clock restarts on release.
    result = run.listen(signal);
    await clock.advance(30_000);
    run.setTalking(true);
    await clock.advance(5 * MINUTE);
    run.setTalking(false);
    await clock.advance(MINUTE);
    await settle();
    run.submitAnswer(typed("I'm writing the loop."));
    assert.equal((await result).type, "answer");
    assert.deepEqual(types().slice(2), ["interviewer_said", "quiet", "answer"]);
  });

  it("reports autocomplete when the candidate turns it on, and with the code", async () => {
    const { run, types } = codingSetup();
    run.updateCode("x", "typescript", true);
    run.checkpoint(typed("Done."), "x", "typescript", null, true);
    const cp = await run.listen(new AbortController().signal);
    assert.ok(cp.type === "checkpoint" && "autocomplete" in cp && cp.autocomplete);
    assert.equal(run.codingState()?.autocomplete, true);
    assert.deepEqual(types().slice(2), ["autocomplete", "checkpoint"]);
  });

  it("whiteboard: checkpoints a region with its image, diffs the board text, ends with the board", async () => {
    const clock = new FakeClock();
    const events: RoundEventInput[] = [];
    const run = new RoundRun(
      {
        clock,
        durationMs: 60 * MINUTE,
        log: (event) => events.push(event),
        whiteboard: {
          problem: { title: "URL shortener", statement: "Design it.", requirements: [] },
          nudgeAfterMs: 10 * MINUTE,
          quietAfterMs: 60 * MINUTE,
        },
      },
      "whiteboard",
      60,
    );
    const label = (id: string, of: string, text: string) => ({
      id,
      type: "text",
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      text,
      containerId: of,
    });
    const scene = [
      { id: "api", type: "rectangle", x: 0, y: 0, width: 100, height: 50 },
      label("t1", "api", "API"),
      { id: "kv", type: "rectangle", x: 300, y: 0, width: 100, height: 50 },
      label("t2", "kv", "Key-value store"),
      {
        id: "a",
        type: "arrow",
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        startBinding: { elementId: "api" },
        endBinding: { elementId: "kv" },
      },
    ];
    run.updateBoard(scene.slice(0, 2), "QUJD");
    assert.equal(run.boardState()?.scene.length, 2);
    run.boardCheckpoint(typed("Reads go to the store."), scene, ["kv"], "UE5H");
    const cp = await run.listen(new AbortController().signal);
    assert.ok(cp.type === "checkpoint" && "board" in cp);
    assert.deepEqual(cp.selection?.region, ["Key-value store"]);
    assert.equal(cp.image, "UE5H");
    assert.match(cp.diffSinceCheckpoint, /\+- "API" → "Key-value store"/);

    run.updateBoard(
      [...scene, { id: "c", type: "ellipse", x: 0, y: 200, width: 50, height: 50 }],
      null,
    );
    run.endByUser();
    const ended = await run.listen(new AbortController().signal);
    assert.ok(ended.type === "ended_by_user" && ended.finalBoard);
    assert.equal(ended.finalBoard.image, "QUJD");
    assert.equal(
      ended.finalBoard.diffSinceCheckpoint,
      [
        "@@ -1,5 +1,6 @@",
        "-Boxes (2):",
        "+Boxes (3):",
        ' - "API" (rectangle)',
        ' - "Key-value store" (rectangle)',
        "+- (unlabelled ellipse) (ellipse)",
        " Connections (1):",
        ' - "API" → "Key-value store"',
      ].join("\n"),
    );
    assert.deepEqual(
      events.map((e) => e.type),
      ["round_started", "problem_set", "board_checkpoint", "ended_by_user", "final_board"],
    );
  });

  it("reports integrity with the next listen result and logs it, without waking the model", async () => {
    const { clock, run, events } = codingSetup();
    run.focus(true);
    await clock.advance(1000);
    run.focus(false); // a second away: not reported
    run.focus(true);
    await clock.advance(12_000);
    run.focus(false);
    run.paste("code", 140, 5, 3);
    run.typingBurst(60, 1500);
    run.submitAnswer(typed("Here is my approach."));
    const result = await run.listen(new AbortController().signal);
    assert.equal(result.type, "answer");
    assert.deepEqual(result.integrity, [
      "left the page for 12 s",
      "pasted 5 lines (140 characters) into the editor at line 3",
      "typed 60 characters in 1.5 s",
    ]);
    run.submitAnswer(typed("Next."));
    assert.equal((await run.listen(new AbortController().signal)).integrity, undefined);
    assert.deepEqual(
      events.filter((e) => ["focus_lost", "paste", "typing_burst"].includes(e.type)),
      [
        { type: "focus_lost", awayMs: 12_000 },
        { type: "paste", where: "code", chars: 140, lines: 5, startLine: 3 },
        { type: "typing_burst", chars: 60, ms: 1500 },
      ],
    );
  });

  it("gives the final code as the round's artifact file", () => {
    const { run } = codingSetup();
    run.updateCode("print(1)", "python", false);
    assert.deepEqual(run.artifactFile(), { name: "artifact.py", content: "print(1)" });
    assert.equal(setup().run.artifactFile(), null);
  });
});

describe("RoundRun with a runnable project", () => {
  function projectSetup() {
    const clock = new FakeClock();
    const events: RoundEventInput[] = [];
    const run = new RoundRun(
      {
        clock,
        durationMs: 45 * MINUTE,
        log: (event) => events.push(event),
        coding: {
          problem: { title: "Users", statement: "List users.", requirements: ["R1: list"] },
          nudgeAfterMs: 10 * MINUTE,
          quietAfterMs: 60 * MINUTE,
          project: {
            stack: "react",
            files: [
              { path: "src/main.tsx", content: "render(<App />);" },
              {
                path: "src/App.tsx",
                content: "export default function App() {\n  return null;\n}",
              },
            ],
            visibleTests: [{ name: "app.test.tsx", content: 'test("R1: lists", () => {});' }],
          },
        },
      },
      "coding",
      45,
    );
    return { run, events, types: () => events.map((e) => e.type) };
  }

  it("opens on App.tsx and shows the project to the page", () => {
    const { run } = projectSetup();
    const project = run.codingState()?.project;
    assert.equal(project?.active, "src/App.tsx");
    assert.deepEqual(
      project?.files.map((f) => f.path),
      ["src/main.tsx", "src/App.tsx"],
    );
    assert.equal(run.codingState()?.code, "export default function App() {\n  return null;\n}");
    assert.equal(run.codingState()?.language, "typescript");
  });

  it("checkpoints a file with the diff of every changed file", async () => {
    const { run, events } = projectSetup();
    const app = "export default function App() {\n  return <ul />;\n}";
    const files = [
      { path: "src/main.tsx", content: "render(<App />);" },
      { path: "src/App.tsx", content: app },
      { path: "src/api.ts", content: "export const url = '/api';" },
    ];
    run.checkpoint(
      typed("I render a list."),
      app,
      "typescript",
      { startLine: 2, endLine: 2 },
      false,
      {
        file: "src/App.tsx",
        files,
      },
    );
    const result = await run.listen(new AbortController().signal);
    assert.equal(result.type, "checkpoint");
    if (result.type !== "checkpoint" || !("files" in result))
      throw new Error("not a code checkpoint");
    assert.deepEqual(result.selection, {
      file: "src/App.tsx",
      startLine: 2,
      endLine: 2,
      code: "2|   return <ul />;",
    });
    assert.match(result.diffSinceCheckpoint, /^--- src\/App\.tsx\n@@/);
    assert.match(
      result.diffSinceCheckpoint,
      /--- src\/api\.ts \(new file\)\n@@ -0,0 \+1,1 @@\n\+export const url/,
    );
    assert.deepEqual(result.files, [
      { path: "src/api.ts", lines: 1 },
      { path: "src/App.tsx", lines: 3 },
      { path: "src/main.tsx", lines: 1 },
    ]);
    assert.equal(result.totalLines, 5);
    const logged = events.find((e) => e.type === "checkpoint");
    assert.ok(logged && "file" in logged && logged.file === "src/App.tsx");
  });

  it("hands test runs to the next listen and logs them; the end carries the project", async () => {
    const { run, types } = projectSetup();
    assert.equal(run.startTests(), true);
    assert.equal(run.startTests(), false);
    assert.equal(run.codingState()?.project?.testing, true);
    run.finishTests({
      built: true,
      buildErrors: [],
      tests: [
        { name: "R1: lists", passed: true },
        { name: "R2: loads", passed: false, error: "no Loading…" },
      ],
      output: "",
      timedOut: false,
    });
    assert.equal(run.codingState()?.project?.lastTests?.tests.length, 2);
    run.updateProject(
      [
        { path: "src/main.tsx", content: "render(<App />);" },
        { path: "src/App.tsx", content: "export default () => <ul />;" },
      ],
      "src/App.tsx",
      false,
    );
    run.endByUser();
    const end = await run.listen(new AbortController().signal);
    assert.equal(end.type, "ended_by_user");
    assert.deepEqual(end.tests, ['ran the visible tests: 1 of 2 passing; failing: "R2: loads"']);
    assert.ok(end.type === "ended_by_user" && end.finalProject);
    assert.deepEqual(
      end.finalProject.files.map((f) => f.path),
      ["src/main.tsx", "src/App.tsx"],
    );
    assert.match(end.finalProject.diffSinceCheckpoint, /\+export default \(\) => <ul \/>;/);
    assert.equal(run.artifactFile(), null);
    assert.deepEqual(
      types().filter((t) => t !== "round_started" && t !== "problem_set"),
      ["tests_run", "ended_by_user", "final_project"],
    );
  });

  it("keeps the last good preview when a build fails", () => {
    const { run } = projectSetup();
    assert.equal(run.startPreview(), true);
    run.finishPreview({ url: "/preview/a" });
    run.startPreview();
    run.finishPreview({ errors: [{ file: "src/App.tsx", line: 1, text: "Expected }" }] });
    const preview = run.codingState()?.project?.preview;
    assert.equal(preview?.url, "/preview/a");
    assert.equal(preview?.errors.length, 1);
    assert.equal(preview?.seq, 2);
    assert.equal(preview?.building, false);
  });
});
