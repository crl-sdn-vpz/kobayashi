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
  /** From the end of the interviewer's spoken line to the candidate pressing to talk. */
  startDelayMs?: number;
}

/** What a round writes to its event log; the store adds seq and t. */
export type RoundEventInput =
  | { type: "round_started"; roundType: string; minutes: number }
  | { type: "interviewer_said"; text: string; kind: SayKind }
  | ({ type: "answer"; late: boolean } & Answer)
  | { type: "ended_by_user" }
  | { type: "no_start"; afterMs: number }
  | { type: "time_up" }
  | { type: "round_ended"; verdict: string; endedBy: string };

/** What `listen` returns to the model during a round. */
export type RoundListenResult =
  | ({ type: "answer"; remainingSeconds: number } & Answer)
  | { type: "ended_by_user"; remainingSeconds: number }
  | { type: "no_start"; afterMs: number; remainingSeconds: number }
  | { type: "time_up"; remainingSeconds: 0 };

type Arrival =
  | ({ type: "answer" } & Answer)
  | { type: "ended_by_user" }
  | { type: "no_start"; afterMs: number };

export interface RoundRunOptions {
  clock: Clock;
  durationMs: number;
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
  /** When the candidate asked to end: the clock stops there. */
  #endRequestedAt: number | null = null;
  #endDelivered = false;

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
    return (this.#endRequestedAt ?? this.#opts.clock.now()) - this.#startedAt;
  }

  /** True once the candidate asked to end or time ran out: only the verdict is left. */
  isEnding(): boolean {
    return this.#endRequestedAt !== null || this.isTimeUp();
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
    // Words that arrive after the candidate ended the round are kept in the log, not asked about.
    if (this.#endRequestedAt === null) this.#arrivals.push({ type: "answer", ...answer });
  }

  /** The candidate ended the round: the clock stops now. Pressing End again changes nothing. */
  endByUser(): void {
    if (this.#endRequestedAt !== null) return;
    this.#endRequestedAt = this.#opts.clock.now();
    this.#stopped.abort();
    this.#log({ type: "ended_by_user" });
    this.#arrivals.push({ type: "ended_by_user" });
  }

  /** Realistic pace: the candidate did not start answering within the window after a question. */
  noStart(afterMs: number): void {
    if (this.isEnding()) return;
    this.#log({ type: "no_start", afterMs });
    this.#arrivals.push({ type: "no_start", afterMs });
  }

  /**
   * Resolves at the earlier of something the candidate did and the round deadline (`time_up`).
   * Nothing else wakes it: the model costs nothing while the candidate thinks. Rejects if `signal`
   * aborts.
   */
  async listen(signal: AbortSignal): Promise<RoundListenResult> {
    // Once the candidate has ended the round, every listen says so at once: nothing else is coming.
    if (this.#endDelivered)
      return { type: "ended_by_user", remainingSeconds: this.remainingSeconds() };
    // Arrivals first, even after the deadline: a late answer is still the candidate's.
    const arrival = await this.#arrivals.next(
      signal,
      this.#endRequestedAt === null ? this.remainingMs() : 0,
    );
    if (arrival?.type === "ended_by_user") this.#endDelivered = true;
    if (arrival) return { ...arrival, remainingSeconds: this.remainingSeconds() };
    if (this.#endRequestedAt !== null) {
      this.#endDelivered = true;
      return { type: "ended_by_user", remainingSeconds: this.remainingSeconds() };
    }
    this.#markTimeUp();
    return { type: "time_up", remainingSeconds: 0 };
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
