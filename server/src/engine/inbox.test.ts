import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FakeClock } from "./fake-clock.ts";
import { Inbox } from "./inbox.ts";

describe("Inbox", () => {
  it("returns browser actions in order", async () => {
    const inbox = new Inbox(new FakeClock());
    inbox.push({ type: "briefing_submitted", sessionId: "s-1", researchCopied: false });
    inbox.push({ type: "plan_accepted", sessionId: "s-1" });
    const signal = new AbortController().signal;
    assert.equal((await inbox.listen(signal)).type, "briefing_submitted");
    assert.equal((await inbox.listen(signal)).type, "plan_accepted");
  });

  it("wakes a waiting listen, and otherwise waits with no time limit", async () => {
    const clock = new FakeClock();
    const inbox = new Inbox(clock);
    const first = inbox.listen(new AbortController().signal);
    await clock.advance(10_000);
    inbox.push({ type: "round_start_requested", sessionId: "s-1", round: 2 });
    assert.deepEqual(await first, { type: "round_start_requested", sessionId: "s-1", round: 2 });
    let settled = false;
    const second = inbox.listen(new AbortController().signal).then((e) => {
      settled = true;
      return e;
    });
    await clock.advance(24 * 60 * 60_000);
    assert.equal(settled, false);
    inbox.push({ type: "session_ended" });
    assert.deepEqual(await second, { type: "session_ended" });
  });

  it("keeps an action queued when the waiting call is cancelled", async () => {
    const clock = new FakeClock();
    const inbox = new Inbox(clock);
    const cancel = new AbortController();
    const pending = inbox.listen(cancel.signal);
    cancel.abort(new Error("user-cancel"));
    await assert.rejects(pending, /user-cancel/);
    inbox.push({ type: "plan_accepted", sessionId: "s-1" });
    assert.equal((await inbox.listen(new AbortController().signal)).type, "plan_accepted");
  });
});
