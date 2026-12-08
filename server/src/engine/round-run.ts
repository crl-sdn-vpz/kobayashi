import type { Alternative, SayKind } from "@kobayashi/protocol";
import type { Clock } from "./clock.ts";
import { WaitQueue } from "./wait-queue.ts";

export type AnswerSource = "speech" | "text";

export interface Answer {
  text: string;
  source: AnswerSource;
  /** Other readings from speech recognition, best first; empty for typed answers. */
  alternatives: Alternative[];
  speakingMs?: number;
}

/** What a round writes to its event log; the store adds seq and t. */
export type RoundEventInput =
  | { type: "round_started"; roundType: string; minutes: number }
  | { type: "interviewer_said"; text: string; kind: SayKind }
  | ({ type: "answer"; late: boolean } & Answer)
  | { type: "ended_by_user" }
  | { type: "time_up" }
  | { type: "round_ended"; verdict: string; endedBy: string };

/** What `listen` returns to the model during a round. */
export type RoundListenResult =
  | ({ type: "answer"; remainingSeconds: number } & Answer)
  | { type: "ended_by_user"; remainingSeconds: number }
  | { type: "still_waiting"; remainingSeconds: number }
  | { type: "time_up"; remainingSeconds: 0 };

type Arrival = ({ type: "answer" } & Answer) | { type: "ended_by_user" };

export interface RoundRunOptions {
  clock: Clock;
  durationMs: number;
  stillWaitingMs: number;
  /** Appends one event to the round's log; called synchronously, in order. */
  log: (event: RoundEventInput, elapsedMs: number) => void;
}

/** One running round: its timer and what the candidate has said that `listen` has not returned yet. */
export class RoundRun {
  readonly #opts: RoundRunOptions;
  readonly #startedAt: number;
  readonly #stopped = new AbortController();
  readonly #arrivals: WaitQueue<Arrival>;
  #timeUpLogged = false;

  constructor(opts: RoundRunOptions, roundType: string, minutes: number) {
    this.#opts = opts;
    this.#startedAt = opts.clock.now();
    this.#arrivals = new WaitQueue(opts.clock);
    this.#log({ type: "round_started", roundType, minutes });
    opts.clock.sleep(opts.durationMs, this.#stopped.signal).then(
      () => this.#markTimeUp(),
      () => {},
    );
  }

  elapsedMs(): number {
    return this.#opts.clock.now() - this.#startedAt;
  }

  remainingMs(): number {
    return Math.max(0, this.#opts.durationMs - this.elapsedMs());
  }

  remainingSeconds(): number {
    return Math.ceil(this.remainingMs() / 1000);
  }

  isTimeUp(): boolean {
    return this.remainingMs() === 0;
  }

  say(text: string, kind: SayKind): void {
    this.#log({ type: "interviewer_said", text, kind });
  }

  submitAnswer(answer: Answer): void {
    this.#log({ type: "answer", late: this.isTimeUp(), ...answer });
    this.#arrivals.push({ type: "answer", ...answer });
  }

  endByUser(): void {
    this.#log({ type: "ended_by_user" });
    this.#arrivals.push({ type: "ended_by_user" });
  }

  /**
   * Resolves at the earliest of: something the candidate did, the round deadline (`time_up`), or
   * `stillWaitingMs` with nothing to report (`still_waiting`). Rejects if `signal` aborts.
   */
  async listen(signal: AbortSignal): Promise<RoundListenResult> {
    const giveUpAt = this.#opts.clock.now() + this.#opts.stillWaitingMs;
    for (;;) {
      const untilGiveUp = giveUpAt - this.#opts.clock.now();
      // Arrivals first, even after the deadline: a late answer is still the candidate's.
      const arrival = await this.#arrivals.next(
        signal,
        this.isTimeUp() ? 0 : Math.min(untilGiveUp, this.remainingMs()),
      );
      if (arrival) return { ...arrival, remainingSeconds: this.remainingSeconds() };
      if (this.isTimeUp()) {
        this.#markTimeUp();
        return { type: "time_up", remainingSeconds: 0 };
      }
      if (this.#opts.clock.now() >= giveUpAt)
        return { type: "still_waiting", remainingSeconds: this.remainingSeconds() };
    }
  }

  /** Records the end and stops the timer. */
  end(verdict: string, endedBy: string): void {
    this.#log({ type: "round_ended", verdict, endedBy });
    this.#stopped.abort();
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
