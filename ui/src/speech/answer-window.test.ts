import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AnswerWindow } from "./answer-window.ts";

describe("AnswerWindow", () => {
  it("measures the time from the end of the question to pressing to talk", () => {
    const w = new AnswerWindow(5_000);
    assert.equal(w.start(100), null);
    w.open(1_000);
    assert.equal(w.left(3_000), 3_000);
    assert.equal(w.expired(3_000), false);
    assert.equal(w.start(3_400), 2_400);
    assert.equal(w.left(9_000), null);
    assert.equal(w.expired(9_000), false);
  });

  it("expires once after the window, and still times a late start", () => {
    const w = new AnswerWindow(5_000);
    w.open(0);
    assert.equal(w.expired(4_999), false);
    assert.equal(w.expired(5_000), true);
    assert.equal(w.expired(6_000), false);
    assert.equal(w.left(6_000), null);
    assert.equal(w.start(7_250), 7_250);
  });
});
