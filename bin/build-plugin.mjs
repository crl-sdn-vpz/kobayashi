#!/usr/bin/env node
// Builds the plugin as users install it (docs/adr/0009): only what runs, in the same layout as
// the repo, so the server's relative paths (server/src/config.ts) still hold.
//   node bin/build-plugin.mjs <out-dir>
// Run `just build` first. Sources, spikes, tests and the launchers in bin/ stay out: claude.ai
// refuses a plugin with a top-level bin/ in Chat and Cowork.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
/** Tracked files under these paths are copied as they are. */
const TRACKED = [
  ".claude-plugin/plugin.json",
  ".claude-plugin/icon.png",
  "skills",
  "presets",
  "kits",
  "challenges/examples",
  "docs/images",
  "README.md",
  "LICENSE",
  "CLA.md",
  "CONTRIBUTING.md",
];
/** Build outputs, which git ignores. */
const BUILT = ["server/dist/kobayashi.mjs", "ui/dist"];
/** The plugin directory refuses a file over 5 MiB (claude.com/docs/plugins/pre-submission-checklist). */
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 512;

const out = process.argv[2];
if (!out) {
  process.stderr.write("usage: build-plugin.mjs <out-dir>\n");
  process.exit(2);
}
const target = resolve(out);
if (target === ROOT || !target.startsWith(`${ROOT}/`)) {
  throw new Error(`out-dir must be inside the repo, not ${target}`);
}

for (const path of BUILT) {
  if (!existsSync(join(ROOT, path))) throw new Error(`${path} is missing: run \`just build\``);
}

rmSync(target, { recursive: true, force: true });
const tracked = execFileSync("git", ["ls-files", "-z", "--", ...TRACKED], { cwd: ROOT })
  .toString()
  .split("\0")
  .filter(Boolean);
for (const file of tracked) copy(file);
for (const path of BUILT) copy(path);

const files = listFiles(target);
const tooBig = files.filter((file) => statSync(file).size > MAX_FILE_BYTES);
if (tooBig.length > 0) throw new Error(`files over 5 MiB: ${tooBig.join(", ")}`);
if (files.length > MAX_FILES) throw new Error(`${files.length} files, over ${MAX_FILES}`);
const bytes = files.reduce((sum, file) => sum + statSync(file).size, 0);
process.stdout.write(
  `plugin built in ${target}: ${files.length} files, ${(bytes / 1024 / 1024).toFixed(1)} MiB\n`,
);

function copy(path) {
  const to = join(target, path);
  mkdirSync(dirname(to), { recursive: true });
  cpSync(join(ROOT, path), to, { recursive: true });
}

function listFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}
