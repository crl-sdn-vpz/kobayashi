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
});
