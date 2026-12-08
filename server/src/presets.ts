import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Preset, type PresetSummary, presetSchema } from "@kobayashi/protocol";

/**
 * The preset loops shipped in presets/<id>/preset.json (docs/adr/0005). Read once at startup; a
 * broken preset stops the server, so it never reaches a user half-valid.
 */
export function loadPresets(dir: string): Preset[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, "preset.json")))
    .map((entry) => {
      const file = join(dir, entry.name, "preset.json");
      const parsed = presetSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
      if (!parsed.success) throw new Error(`${file}: ${parsed.error.message}`);
      if (parsed.data.id !== entry.name)
        throw new Error(`${file}: id "${parsed.data.id}" must match its folder "${entry.name}"`);
      return parsed.data;
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}

/** What the page lists: everything but the scripts, which only the interviewer reads. */
export function presetSummary(preset: Preset): PresetSummary {
  return {
    ...preset,
    rounds: preset.rounds.map((r) => ({
      type: r.type,
      title: r.title,
      minutes: r.minutes,
      scripted: r.script?.length ?? 0,
    })),
  };
}
