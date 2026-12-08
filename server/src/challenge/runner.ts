import { spawn } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, sep } from "node:path";
import type { Challenge } from "@kobayashi/protocol";

export interface TestResult {
  name: string;
  /** e.g. tests/hidden/app.test */
  file?: string;
  passed: boolean;
  ms: number;
  error?: string;
}

export interface RunResult {
  build: { ok: boolean; errors: { file?: string; line?: number; text: string }[] };
  tests: TestResult[];
  /** What the code and the tests printed, cut to a few KB. */
  output: string;
  timedOut: boolean;
  ms: number;
}

/** Runs a project's tests with its stack's kit; a seam for tests of what uses it. */
export type TestRunner = (project: string, out: string, mock?: string) => Promise<RunResult>;

const RUN_TIMEOUT_MS = 30_000;
const SCRIPT_TIMEOUT_MS = 10_000;

/** The kit's runner in a separate Node process with a bare environment (no tokens, no keys). */
export function kitRunner(kitDir: string): TestRunner {
  return (project, out, mock) => {
    const args = [sharedRunner(kitDir), project, "--kit", kitDir, "--out", out];
    if (mock) args.push("--mock", mock);
    args.push("--timeout", String(RUN_TIMEOUT_MS));
    return runKitScript<RunResult>(args, "challenge runner");
  };
}

interface KitConfig {
  /** The kit's own runner, relative to the kit; otherwise the one Node-based kits share. */
  runner?: string;
  /** A file `just setup` installs, without which the kit cannot run. */
  requires?: string;
}

const kitConfig = (kitDir: string): KitConfig =>
  JSON.parse(readFileSync(join(kitDir, "kit.json"), "utf8")) as KitConfig;

/** The runner for a kit: its own, or the one every Node-based kit shares (kits/shared/run.mjs). */
function sharedRunner(kitDir: string): string {
  const { runner } = kitConfig(kitDir);
  return runner ? join(kitDir, runner) : join(kitDir, "..", "shared", "run.mjs");
}

/** Why a kit cannot run here (its packages were never installed), or null if it can. */
export function kitMissing(kitDir: string): string | null {
  const { requires } = kitConfig(kitDir);
  return requires && !existsSync(join(kitDir, requires))
    ? `the ${basename(kitDir)} kit is not installed on this machine (run \`just setup\` in Kobayashi)`
    : null;
}

export interface ScriptResult {
  build: RunResult["build"];
  output: string;
  exitCode: number | null;
  timedOut: boolean;
}

/** Runs a project's scratch file (src/main.ts) with the kit's limits; reports what it printed. */
export function kitScript(
  kitDir: string,
  project: string,
  out: string,
  entry: string,
): Promise<ScriptResult> {
  const args = [sharedRunner(kitDir), project, "--kit", kitDir, "--out", out, "--script", entry];
  args.push("--timeout", String(SCRIPT_TIMEOUT_MS));
  return runKitScript<ScriptResult>(args, "script runner");
}

export type PreviewResult =
  | { ok: true; html: string }
  | { ok: false; errors: { file?: string; line?: number; text: string }[] };

/** Builds a project's live preview with the kit (bundling only: no project code runs). */
export function kitPreview(kitDir: string, project: string, mock?: string): Promise<PreviewResult> {
  const args = [join(kitDir, "runner", "preview.mjs"), project];
  if (mock) args.push("--mock", mock);
  return runKitScript<PreviewResult>(args, "preview builder");
}

/** Runs one of a kit's scripts and parses the JSON it prints. */
function runKitScript<T>(args: string[], what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      env: { PATH: process.env.PATH ?? "" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (c: Buffer) => {
      stdout += c.toString("utf8");
    });
    child.stderr.on("data", (c: Buffer) => {
      stderr += c.toString("utf8");
    });
    // The kit stops the tests at RUN_TIMEOUT_MS; this only catches a stuck build.
    const timer = setTimeout(() => child.kill("SIGKILL"), RUN_TIMEOUT_MS + 30_000);
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(stdout) as T);
      } catch {
        reject(new Error(`${what} failed (exit ${code}): ${stderr.slice(0, 2000)}`));
      }
    });
  });
}

/**
 * Lays out the candidate's project: the stack's base without its src/, the candidate's files
 * (all of src/), the given tests, and the mock API.
 */
export function buildCandidateProject(
  dir: string,
  kitDir: string,
  challenge: Challenge,
  files: { path: string; content: string }[],
  tests: ("visible" | "hidden")[],
): void {
  rmSync(dir, { recursive: true, force: true });
  cpSync(join(kitDir, "base"), dir, { recursive: true });
  rmSync(join(dir, "src"), { recursive: true, force: true });
  const write = (path: string, content: string) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  };
  for (const f of files) write(f.path, f.content);
  if (tests.includes("visible"))
    for (const t of challenge.visibleTests) write(`tests/visible/${t.name}`, t.content);
  if (tests.includes("hidden"))
    for (const t of challenge.hiddenTests) write(`tests/hidden/${t.name}`, t.content);
  if (challenge.mock) write("mock/api.json", JSON.stringify(challenge.mock));
}

/** The files a candidate starts from: the base's src/ with the challenge's starting files over it. */
export function startingFiles(
  kitDir: string,
  challenge: Challenge,
): { path: string; content: string }[] {
  const files = new Map<string, string>();
  const src = join(kitDir, "base", "src");
  for (const name of readdirSync(src, { recursive: true, encoding: "utf8" }).sort()) {
    const full = join(src, name);
    if (statSync(full).isFile())
      files.set(`src/${name.split(sep).join("/")}`, readFileSync(full, "utf8"));
  }
  for (const f of challenge.files) files.set(f.path, f.content);
  return [...files].map(([path, content]) => ({ path, content }));
}

/**
 * Lays out a runnable project: the stack's base, the starting files, optionally the solution over
 * them, and the given tests under tests/visible and tests/hidden.
 */
export function buildProject(
  dir: string,
  kitDir: string,
  challenge: Challenge,
  options: { solution: boolean; tests: ("visible" | "hidden")[] },
): void {
  rmSync(dir, { recursive: true, force: true });
  cpSync(join(kitDir, "base"), dir, { recursive: true });
  const write = (path: string, content: string) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  };
  for (const f of challenge.files) write(f.path, f.content);
  if (options.solution) for (const f of challenge.solution) write(f.path, f.content);
  if (options.tests.includes("visible"))
    for (const t of challenge.visibleTests) write(`tests/visible/${t.name}`, t.content);
  if (options.tests.includes("hidden"))
    for (const t of challenge.hiddenTests) write(`tests/hidden/${t.name}`, t.content);
  if (challenge.mock) write("mock/api.json", JSON.stringify(challenge.mock));
}
