import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clock, duration, minutesTotal } from "./format.ts";

describe("format", () => {
  it("formats a countdown, rounding up partial seconds", () => {
    assert.equal(clock(125_000), "02:05");
    assert.equal(clock(124_001), "02:05");
    assert.equal(clock(3_725_000), "1:02:05");
    assert.equal(clock(-5), "00:00");
  });

  it("formats durations and totals", () => {
    assert.equal(duration(228_000), "3m 48s");
    assert.equal(duration(45_000), "45s");
    assert.equal(minutesTotal(315), "5h 15m");
    assert.equal(minutesTotal(45), "45 min");
    assert.equal(minutesTotal(120), "2h");
  });
});
