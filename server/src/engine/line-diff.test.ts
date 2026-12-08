import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lineDiff } from "./line-diff.ts";

describe("lineDiff", () => {
  it("is empty when nothing changed", () => {
    assert.equal(lineDiff("a\nb", "a\nb"), "");
    assert.equal(lineDiff("", ""), "");
  });

  it("shows a whole new file as added lines", () => {
    assert.equal(
      lineDiff("", "def f():\n    return 1"),
      "@@ -0,0 +1,2 @@\n+def f():\n+    return 1",
    );
  });

  it("shows a changed line with context, and separates distant changes into hunks", () => {
    const before = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"].join("\n");
    const after = ["1", "two", "3", "4", "5", "6", "7", "8", "9", "10", "11"].join("\n");
    assert.equal(
      lineDiff(before, after, 1),
      ["@@ -1,3 +1,3 @@", " 1", "-2", "+two", " 3", "@@ -10,1 +10,2 @@", " 10", "+11"].join("\n"),
    );
  });

  it("aligns inserted lines in the middle instead of rewriting everything after them", () => {
    assert.equal(lineDiff("a\nb\nc\nd", "a\nb\nx\nc\nd", 0), "@@ -2,0 +3,1 @@\n+x");
  });
});
