import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { StoredEvent } from "@kobayashi/protocol";
import { integrityReport } from "./integrity.ts";

const t = new Date().toISOString();
let seq = 0;
const e = (type: string, fields: Record<string, unknown> = {}): StoredEvent => ({
  seq: ++seq,
  t,
  elapsedMs: 0,
  type,
  ...fields,
});

describe("integrityReport", () => {
  it("is null before the round starts", () => {
    assert.equal(integrityReport([]), null);
  });

  it("counts the latest attempt only, including a declaration after the verdict", () => {
    const report = integrityReport([
      e("round_started"),
      e("paste", { chars: 999 }),
      e("round_started"),
      e("focus_lost", { awayMs: 5000 }),
      e("focus_lost", { awayMs: 3000 }),
      e("paste", { chars: 120, lines: 4 }),
      e("typing_burst", { chars: 60, ms: 1500 }),
      e("answer", { startDelayMs: 40_000, speakingMs: 60_000 }),
      e("answer", { startDelayMs: 40_000, speakingMs: 10_000 }),
      e("answer", { startDelayMs: 1_000, speakingMs: 90_000 }),
      e("round_ended"),
      e("self_declared", { noHelp: true }),
    ]);
    assert.deepEqual(report, {
      focusLosses: 2,
      awayMs: 8000,
      pastes: 1,
      pastedChars: 120,
      typingBursts: 1,
      silentThenFluent: 1,
      testRuns: 0,
      previewRuns: 0,
      selfDeclared: true,
    });
  });
});
