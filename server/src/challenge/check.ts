import { join } from "node:path";
import { type Challenge, REQUIREMENT_LABEL } from "@kobayashi/protocol";
import { buildProject, type RunResult, type TestRunner } from "./runner.ts";

export interface CheckResult {
  ok: boolean;
  /** What to fix, one line each, for Claude to act on. */
  failures: string[];
  summary: {
    visibleTests: number;
    hiddenTests: number;
    /** Hidden tests the starting files already pass. */
    hiddenPassingAtStart: number;
    solutionMs: number;
  };
}

const MAX_ERROR = 400;

/**
 * The server's checks before it accepts a problem (docs/adr/0004):
 * 1. the reference solution passes every test, 2. the starting files build and fail at least one
 * hidden test, 3. every test names a requirement and every requirement has a hidden test,
 * 4. everything runs within the time limits.
 */
export async function checkChallenge(
  challenge: Challenge,
  kitDir: string,
  workDir: string,
  run: TestRunner,
): Promise<CheckResult> {
  const failures: string[] = [];
  const solutionDir = join(workDir, "solution");
  const starterDir = join(workDir, "starter");
  const tests = ["visible", "hidden"] as const;
  buildProject(join(solutionDir, "project"), kitDir, challenge, {
    solution: true,
    tests: [...tests],
  });
  buildProject(join(starterDir, "project"), kitDir, challenge, {
    solution: false,
    tests: [...tests],
  });
  const mock = (dir: string) =>
    challenge.mock ? join(dir, "project", "mock", "api.json") : undefined;
  const [solution, starter] = await Promise.all([
    run(join(solutionDir, "project"), join(solutionDir, "out"), mock(solutionDir)),
    run(join(starterDir, "project"), join(starterDir, "out"), mock(starterDir)),
  ]);

  failures.push(...labelFailures(challenge, solution));

  if (!solution.build.ok) failures.push(...buildFailures("the solution", solution));
  else {
    if (solution.timedOut)
      failures.push("the solution's tests did not finish within the time limit");
    for (const t of solution.tests.filter((t) => !t.passed))
      failures.push(`the solution fails ${where(t)}: ${short(t.error)}`);
    const expected = challenge.visibleTests.length + challenge.hiddenTests.length;
    if (solution.tests.length === 0) failures.push(`no test ran${outputNote(solution)}`);
    else if (new Set(solution.tests.map((t) => t.file)).size < expected)
      failures.push(`a test file ran no test${outputNote(solution)}`);
  }

  const hiddenAtStart = starter.tests.filter((t) => t.file?.startsWith("tests/hidden/"));
  if (!starter.build.ok) failures.push(...buildFailures("the starting files", starter));
  else if (!starter.timedOut && hiddenAtStart.length > 0 && hiddenAtStart.every((t) => t.passed))
    failures.push(
      "the starting files already pass every hidden test: leave the work to the candidate",
    );

  return {
    ok: failures.length === 0,
    failures,
    summary: {
      visibleTests: solution.tests.filter((t) => t.file?.startsWith("tests/visible/")).length,
      hiddenTests: solution.tests.filter((t) => t.file?.startsWith("tests/hidden/")).length,
      hiddenPassingAtStart: hiddenAtStart.filter((t) => t.passed).length,
      solutionMs: solution.ms,
    },
  };
}

function labelFailures(challenge: Challenge, run: RunResult): string[] {
  const failures: string[] = [];
  const count = challenge.requirements.length;
  const covered = new Set<number>();
  for (const t of run.tests) {
    const label = REQUIREMENT_LABEL.exec(t.name);
    const n = label ? Number(label[1]) : 0;
    if (n < 1 || n > count)
      failures.push(
        `${where(t)} must start with the requirement it checks, R1 to R${count}, as in "R1: …"`,
      );
    else if (t.file?.startsWith("tests/hidden/")) covered.add(n);
  }
  if (run.build.ok && run.tests.length > 0)
    for (let n = 1; n <= count; n++)
      if (!covered.has(n)) failures.push(`requirement R${n} has no hidden test`);
  return failures;
}

function buildFailures(what: string, run: RunResult): string[] {
  return run.build.errors.map(
    (e) =>
      `${what} do${what.endsWith("s") ? "" : "es"} not build: ${e.file ? `${e.file}${e.line ? `:${e.line}` : ""}: ` : ""}${e.text}`,
  );
}

function where(t: { name: string; file?: string }): string {
  return `test "${t.name}"${t.file ? ` in ${t.file}` : ""}`;
}

function short(text: string | undefined): string {
  if (!text) return "no error message";
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > MAX_ERROR ? `${flat.slice(0, MAX_ERROR)}…` : flat;
}

function outputNote(run: RunResult): string {
  return run.output ? `; output: ${short(run.output)}` : "";
}
