import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BURST_CHARS } from "@kobayashi/protocol";
import { BurstDetector } from "./integrity.ts";

const text = "the quick brown fox jumps over the lazy dog and keeps running far away";

describe("BurstDetector", () => {
  it("reports text typed far faster than a hand types, once", () => {
    const d = new BurstDetector();
    const results = [...text].map((c, i) => d.typed(c, i * 30));
    const bursts = results.filter((r) => r !== null);
    assert.equal(bursts.length, 1);
    assert.equal(bursts[0]?.chars, BURST_CHARS);
  });

  it("ignores fast human typing and a held-down key", () => {
    const human = new BurstDetector();
    assert.ok([...text].every((c, i) => human.typed(c, i * 120) === null));
    const held = new BurstDetector();
    assert.ok(
      Array.from({ length: 80 }, (_, i) => held.typed("-", i * 30)).every((r) => r === null),
    );
  });
});
