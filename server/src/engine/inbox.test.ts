import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FakeClock } from "./fake-clock.ts";
import { Inbox } from "./inbox.ts";

describe("Inbox", () => {
  it("returns browser actions in order", async () => {
    const inbox = new Inbox(new FakeClock(), 90_000);
    inbox.push({ type: "briefing_submitted", sessionId: "s-1" });
    inbox.push({ type: "plan_accepted", sessionId: "s-1" });
    const signal = new AbortController().signal;
    assert.equal((await inbox.listen(signal)).type, "briefing_submitted");
    assert.equal((await inbox.listen(signal)).type, "plan_accepted");
  });

  it("wakes a waiting listen and times out with still_waiting", async () => {
    const clock = new FakeClock();
    const inbox = new Inbox(clock, 90_000);
    const first = inbox.listen(new AbortController().signal);
    await clock.advance(10_000);
    inbox.push({ type: "round_start_requested", sessionId: "s-1", round: 2 });
    assert.deepEqual(await first, { type: "round_start_requested", sessionId: "s-1", round: 2 });
    const second = inbox.listen(new AbortController().signal);
    await clock.advance(90_000);
    assert.deepEqual(await second, { type: "still_waiting" });
  });

  it("keeps an action queued when the waiting call is cancelled", async () => {
    const clock = new FakeClock();
    const inbox = new Inbox(clock, 90_000);
    const cancel = new AbortController();
    const pending = inbox.listen(cancel.signal);
    cancel.abort(new Error("user-cancel"));
    await assert.rejects(pending, /user-cancel/);
    inbox.push({ type: "plan_accepted", sessionId: "s-1" });
    assert.equal((await inbox.listen(new AbortController().signal)).type, "plan_accepted");
  });
});
