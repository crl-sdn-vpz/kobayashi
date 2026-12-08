import type { Clock } from "./clock.ts";

/** What a round writes to its event log; the engine adds seq, t and elapsedMs. */
export type RoundEventInput =
  | { type: "round_started"; roundType: string; minutes: number }
  | { type: "interviewer_said"; text: string }
  | { type: "answer"; text: string; late: boolean }
  | { type: "time_up" }
  | { type: "round_ended"; verdict: string; endedBy: string };

/** What `listen` returns to the model. */
export type ListenResult =
  | { type: "answer"; text: string; remainingSeconds: number }
  | { type: "still_waiting"; remainingSeconds: number }
  | { type: "time_up"; remainingSeconds: 0 };

export interface RoundRunOptions {
  clock: Clock;
  durationMs: number;
  stillWaitingMs: number;
  /** Appends one event to the round's log; called synchronously, in order. */
  log: (event: RoundEventInput, elapsedMs: number) => void;
}

/**
 * One running round: its timer and the queue of events waiting for `listen`. Events are removed
 * from the queue only when a `listen` call returns them, so a cancelled call loses nothing.
 */
export class RoundRun {
  readonly #opts: RoundRunOptions;
  readonly #startedAt: number;
  readonly #stopped = new AbortController();
  readonly #queue: { type: "answer"; text: string }[] = [];
  readonly #wakers = new Set<() => void>();
  #timeUpLogged = false;

  constructor(opts: RoundRunOptions, roundType: string, minutes: number) {
    this.#opts = opts;
    this.#startedAt = opts.clock.now();
    this.#log({ type: "round_started", roundType, minutes });
    opts.clock.sleep(opts.durationMs, this.#stopped.signal).then(
      () => this.#markTimeUp(),
      () => {},
    );
  }

  elapsedMs(): number {
    return this.#opts.clock.now() - this.#startedAt;
  }

  remainingSeconds(): number {
    return Math.max(0, Math.ceil((this.#opts.durationMs - this.elapsedMs()) / 1000));
  }

  isTimeUp(): boolean {
    return this.elapsedMs() >= this.#opts.durationMs;
  }

  say(text: string): void {
    this.#log({ type: "interviewer_said", text });
  }

  submitAnswer(text: string): void {
    this.#log({ type: "answer", text, late: this.isTimeUp() });
    this.#queue.push({ type: "answer", text });
    for (const wake of this.#wakers) wake();
  }

  /**
   * Resolves at the earliest of: a queued event, the round deadline (`time_up`), or
   * `stillWaitingMs` with nothing to report (`still_waiting`). Rejects if `signal` aborts.
   */
  async listen(signal: AbortSignal): Promise<ListenResult> {
    const { clock, stillWaitingMs } = this.#opts;
    const giveUpAt = clock.now() + stillWaitingMs;
    for (;;) {
      signal.throwIfAborted();
      const next = this.#queue.shift();
      if (next) return { ...next, remainingSeconds: this.remainingSeconds() };
      if (this.isTimeUp()) {
        this.#markTimeUp();
        return { type: "time_up", remainingSeconds: 0 };
      }
      const untilGiveUp = giveUpAt - clock.now();
      if (untilGiveUp <= 0)
        return { type: "still_waiting", remainingSeconds: this.remainingSeconds() };
      const untilDeadline = this.#opts.durationMs - this.elapsedMs();
      await this.#waitForArrival(Math.min(untilGiveUp, untilDeadline), signal);
    }
  }

  /** Records the end and stops the timer. */
  end(verdict: string, endedBy: string): void {
    this.#log({ type: "round_ended", verdict, endedBy });
    this.#stopped.abort();
  }

  async #waitForArrival(ms: number, signal: AbortSignal): Promise<void> {
    const wait = new AbortController();
    const wake = () => wait.abort();
    this.#wakers.add(wake);
    signal.addEventListener("abort", wake, { once: true });
    try {
      await this.#opts.clock.sleep(ms, wait.signal);
    } catch {
      // Woken early by an arrival or by the caller's signal; the listen loop re-checks both.
    } finally {
      this.#wakers.delete(wake);
      signal.removeEventListener("abort", wake);
    }
  }

  #markTimeUp(): void {
    if (this.#timeUpLogged) return;
    this.#timeUpLogged = true;
    this.#log({ type: "time_up" });
  }

  #log(event: RoundEventInput): void {
    this.#opts.log(event, Math.round(this.elapsedMs()));
  }
}
