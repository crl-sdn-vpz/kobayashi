import type { Clock } from "./clock.ts";
import { WaitQueue } from "./wait-queue.ts";

/** What the user did in the browser between rounds, for the model to act on. */
export type InboxEvent =
  | { type: "briefing_submitted"; sessionId: string }
  | { type: "session_opened"; sessionId: string }
  | { type: "plan_accepted"; sessionId: string }
  | { type: "plan_change_requested"; sessionId: string; request: string }
  | { type: "round_start_requested"; sessionId: string; round: number };

export type InboxListenResult = InboxEvent | { type: "still_waiting" };

export class Inbox {
  readonly #queue: WaitQueue<InboxEvent>;
  readonly #stillWaitingMs: number;

  constructor(clock: Clock, stillWaitingMs: number) {
    this.#queue = new WaitQueue(clock);
    this.#stillWaitingMs = stillWaitingMs;
  }

  push(event: InboxEvent): void {
    this.#queue.push(event);
  }

  async listen(signal: AbortSignal): Promise<InboxListenResult> {
    return (await this.#queue.next(signal, this.#stillWaitingMs)) ?? { type: "still_waiting" };
  }
}
