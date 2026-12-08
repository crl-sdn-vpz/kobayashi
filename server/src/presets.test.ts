import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { PRESETS_DIR } from "./config.ts";
import { loadPresets, presetSummary } from "./presets.ts";

const scratch = mkdtempSync(join(tmpdir(), "kobayashi-presets-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

describe("presets", () => {
  it("loads every preset shipped in presets/", () => {
    const presets = loadPresets(PRESETS_DIR);
    assert.ok(presets.length >= 3);
    for (const p of presets)
      assert.ok(
        p.rounds.some((r) => r.script || r.stack),
        p.id,
      );
  });

  it("refuses a preset whose id does not match its folder", () => {
    mkdirSync(join(scratch, "wrong"));
    const [preset] = loadPresets(PRESETS_DIR);
    writeFileSync(join(scratch, "wrong", "preset.json"), JSON.stringify({ ...preset }));
    assert.throws(() => loadPresets(scratch), /must match its folder "wrong"/);
  });

  it("lists rounds without their scripts", () => {
    const [preset] = loadPresets(PRESETS_DIR).filter((p) => p.rounds.some((r) => r.script));
    assert.ok(preset);
    const summary = JSON.stringify(presetSummary(preset));
    assert.ok(!summary.includes('"script"') && !summary.includes('"notes"'));
  });
});
