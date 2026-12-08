import { spawn } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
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

/** The kit's runner in a separate Node process with a bare environment (no tokens, no keys). */
export function kitRunner(kitDir: string): TestRunner {
  return (project, out, mock) =>
    new Promise((resolve, reject) => {
      const args = [join(kitDir, "runner", "run.mjs"), project, "--out", out];
      if (mock) args.push("--mock", mock);
      args.push("--timeout", String(RUN_TIMEOUT_MS));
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
          resolve(JSON.parse(stdout) as RunResult);
        } catch {
          reject(new Error(`challenge runner failed (exit ${code}): ${stderr.slice(0, 2000)}`));
        }
      });
    });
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
