import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  Challenge,
  ChallengeStack,
  ProjectFile,
  ScriptRunView,
  TestRunView,
} from "@kobayashi/protocol";
import { STACKS } from "@kobayashi/protocol";
import { KobayashiError } from "../errors.ts";
import type { SessionStore } from "../store/session-store.ts";
import { type CheckResult, checkChallenge } from "./check.ts";
import { readChallenge } from "./folder.ts";
import { stackMissing } from "./kits.ts";
import {
  buildCandidateProject,
  kitPreview,
  kitRunner,
  kitScript,
  type PreviewResult,
  type RunResult,
  startingFiles,
  type TestRunner,
} from "./runner.ts";

/** A first try and two fixes; then the round falls back to a built-in example (docs/adr/0004). */
export const CHALLENGE_ATTEMPTS = 3;

export type SaveResult =
  | { accepted: true; saved: string; summary: CheckResult["summary"] }
  | { accepted: false; failures: string[]; attemptsLeft: number }
  | {
      accepted: false;
      failures: string[];
      fallback: { example: string; title: string; saved: string };
    };

interface ChallengesOptions {
  store: SessionStore;
  kitsDir: string;
  examplesDir: string;
  /** Tests replace the kit runner and the preview builder. */
  runner?: (kitDir: string) => TestRunner;
  previewer?: (kitDir: string, project: string, mock?: string) => Promise<PreviewResult>;
}

/** The final run of every test, for Claude's final review: evidence, never the verdict itself. */
export interface FinalTests {
  built: boolean;
  buildErrors: TestRunView["buildErrors"];
  passed: number;
  failed: number;
  tests: { name: string; hidden: boolean; passed: boolean; error?: string }[];
  timedOut: boolean;
}

/** Runnable problems for coding rounds: checks what Claude writes and keeps what passes. */
export class Challenges {
  readonly #store: SessionStore;
  readonly #kitsDir: string;
  readonly #examplesDir: string;
  readonly #runner: (kitDir: string) => TestRunner;
  readonly #previewer: NonNullable<ChallengesOptions["previewer"]>;

  constructor({
    store,
    kitsDir,
    examplesDir,
    runner = kitRunner,
    previewer = kitPreview,
  }: ChallengesOptions) {
    this.#store = store;
    this.#kitsDir = kitsDir;
    this.#examplesDir = examplesDir;
    this.#runner = runner;
    this.#previewer = previewer;
  }

  /** The project a round starts from: the stack's base src/ with the problem's starting files. */
  startingFiles(challenge: Challenge): ProjectFile[] {
    return startingFiles(join(this.#kitsDir, challenge.stack), challenge);
  }

  /** The candidate pressed Test: the visible tests on their project as it is. */
  async runVisibleTests(challenge: Challenge, files: ProjectFile[]): Promise<TestRunView> {
    const run = await this.#run(challenge, files, ["visible"]);
    return {
      built: run.build.ok,
      buildErrors: run.build.errors,
      tests: run.tests.map(({ name, passed, error }) => ({
        name,
        passed,
        ...(error ? { error } : {}),
      })),
      output: run.output,
      timedOut: run.timedOut,
    };
  }

  /** Every test, visible and hidden, on the final project. */
  async finalTests(challenge: Challenge, files: ProjectFile[]): Promise<FinalTests> {
    const run = await this.#run(challenge, files, ["visible", "hidden"]);
    const tests = run.tests.map((t) => ({
      name: t.name,
      hidden: t.file?.startsWith("tests/hidden/") ?? false,
      passed: t.passed,
      ...(t.error ? { error: t.error.slice(0, 600) } : {}),
    }));
    const passed = tests.filter((t) => t.passed).length;
    return {
      built: run.build.ok,
      buildErrors: run.build.errors,
      passed,
      failed: tests.length - passed,
      tests,
      timedOut: run.timedOut,
    };
  }

  /** The candidate pressed Run in a stack without a UI: the scratch file runs, its output comes back. */
  async runScript(challenge: Challenge, files: ProjectFile[]): Promise<ScriptRunView> {
    const kitDir = join(this.#kitsDir, challenge.stack);
    const work = mkdtempSync(join(tmpdir(), "kobayashi-script-"));
    try {
      buildCandidateProject(join(work, "project"), kitDir, challenge, files, []);
      const run = await kitScript(
        kitDir,
        join(work, "project"),
        join(work, "out"),
        STACKS[challenge.stack].entry,
      );
      return {
        built: run.build.ok,
        buildErrors: run.build.errors,
        output: run.output,
        exitCode: run.exitCode,
        timedOut: run.timedOut,
      };
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }

  /** The candidate pressed Run: their project bundled for the live preview. */
  async preview(challenge: Challenge, files: ProjectFile[]): Promise<PreviewResult> {
    const kitDir = join(this.#kitsDir, challenge.stack);
    const work = mkdtempSync(join(tmpdir(), "kobayashi-preview-"));
    try {
      buildCandidateProject(join(work, "project"), kitDir, challenge, files, []);
      const mock = challenge.mock ? join(work, "project", "mock", "api.json") : undefined;
      return await this.#previewer(kitDir, join(work, "project"), mock);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }

  async #run(
    challenge: Challenge,
    files: ProjectFile[],
    tests: ("visible" | "hidden")[],
  ): Promise<RunResult> {
    const kitDir = join(this.#kitsDir, challenge.stack);
    const work = mkdtempSync(join(tmpdir(), "kobayashi-run-"));
    try {
      buildCandidateProject(join(work, "project"), kitDir, challenge, files, tests);
      const mock = challenge.mock ? join(work, "project", "mock", "api.json") : undefined;
      return await this.#runner(kitDir)(join(work, "project"), join(work, "out"), mock);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }

  /** Why a stack's problems cannot run on this machine, or null if they can. */
  stackMissing(stack: ChallengeStack): string | null {
    return stackMissing(this.#kitsDir, stack);
  }

  async save(sessionId: string, round: number, challenge: Challenge): Promise<SaveResult> {
    const planned = this.#store.plan(sessionId)?.rounds[round - 1];
    if (!planned) throw new KobayashiError(`session ${sessionId} has no planned round ${round}`);
    if (planned.type !== "coding" || !planned.stack)
      throw new KobayashiError(
        `round ${round} is not a runnable coding round: plan it with type "coding" and a \`stack\``,
      );
    if (challenge.stack !== planned.stack)
      throw new KobayashiError(`round ${round} is planned for the "${planned.stack}" stack`);
    if (this.#store.roundStates(sessionId)[round - 1] !== "not_started")
      throw new KobayashiError(`round ${round} has already started; its problem cannot change`);

    const kitDir = join(this.#kitsDir, challenge.stack);
    const missing = stackMissing(this.#kitsDir, challenge.stack);
    if (missing)
      throw new KobayashiError(
        `${missing}: the page asks the user to install it. Wait (listen) for kit_installed, then save this problem, or kit_skipped: the round runs without tests, so save none.`,
      );
    const work = mkdtempSync(join(tmpdir(), "kobayashi-check-"));
    let check: CheckResult;
    try {
      check = await checkChallenge(challenge, kitDir, work, this.#runner(kitDir));
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
    this.#store.recordChallengeCheck(sessionId, round, { ok: check.ok, failures: check.failures });
    if (check.ok) {
      const saved = this.#store.saveChallenge(sessionId, round, challenge);
      return { accepted: true, saved, summary: check.summary };
    }
    const attemptsLeft = CHALLENGE_ATTEMPTS - this.#store.failedChallengeChecks(sessionId, round);
    if (attemptsLeft > 0) return { accepted: false, failures: check.failures, attemptsLeft };
    const example = this.#example(challenge.stack, sessionId, round);
    const saved = this.#store.saveChallenge(sessionId, round, example.challenge, example.id);
    return {
      accepted: false,
      failures: check.failures,
      fallback: { example: example.id, title: example.challenge.title, saved },
    };
  }

  /** The stack's built-in examples, avoiding problems the earlier sessions of this one used. */
  #example(
    stack: ChallengeStack,
    sessionId: string,
    round: number,
  ): { id: string; challenge: Challenge } {
    const used = new Set(this.#store.previousProblems(sessionId, round));
    const examples = existsSync(this.#examplesDir)
      ? readdirSync(this.#examplesDir)
          .sort()
          .map((id) => ({ id, challenge: readChallenge(join(this.#examplesDir, id)) }))
          .filter((e) => e.challenge.stack === stack)
      : [];
    const pick = examples.find((e) => !used.has(e.challenge.title)) ?? examples[0];
    if (!pick) throw new KobayashiError(`no built-in example for the "${stack}" stack`);
    return pick;
  }
}
