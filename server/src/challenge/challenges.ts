import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Challenge, ChallengeStack } from "@kobayashi/protocol";
import { KobayashiError } from "../errors.ts";
import type { SessionStore } from "../store/session-store.ts";
import { type CheckResult, checkChallenge } from "./check.ts";
import { readChallenge } from "./folder.ts";
import { kitRunner, type TestRunner } from "./runner.ts";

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
  /** Tests replace the kit runner. */
  runner?: (kitDir: string) => TestRunner;
}

/** Runnable problems for coding rounds: checks what Claude writes and keeps what passes. */
export class Challenges {
  readonly #store: SessionStore;
  readonly #kitsDir: string;
  readonly #examplesDir: string;
  readonly #runner: (kitDir: string) => TestRunner;

  constructor({ store, kitsDir, examplesDir, runner = kitRunner }: ChallengesOptions) {
    this.#store = store;
    this.#kitsDir = kitsDir;
    this.#examplesDir = examplesDir;
    this.#runner = runner;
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
