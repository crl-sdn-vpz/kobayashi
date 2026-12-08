import { KobayashiError } from "../errors.ts";
import type { RoundRun } from "./round-run.ts";

export interface ActiveRound {
  sessionId: string;
  round: number;
  run: RoundRun;
}

/** The rounds whose timers are running in this server process. One at a time: one candidate. */
export class ActiveRounds {
  #current: ActiveRound | null = null;

  /** Throws if a round is running, so a new one is never started (or logged) alongside it. */
  ensureIdle(): void {
    if (this.#current) {
      const { sessionId, round } = this.#current;
      throw new KobayashiError(
        `round ${round} of session ${sessionId} is still running; end it with round_end first`,
      );
    }
  }

  start(active: ActiveRound): void {
    this.ensureIdle();
    this.#current = active;
  }

  get(sessionId: string): ActiveRound {
    if (this.#current?.sessionId !== sessionId) {
      throw new KobayashiError(
        `no round is running for session ${sessionId}. If the server restarted, call round_start again, or round_end to record a verdict from the log.`,
      );
    }
    return this.#current;
  }

  current(): ActiveRound | null {
    return this.#current;
  }

  find(sessionId: string, round: number): ActiveRound | null {
    const c = this.#current;
    return c && c.sessionId === sessionId && c.round === round ? c : null;
  }

  clear(): void {
    this.#current = null;
  }
}
