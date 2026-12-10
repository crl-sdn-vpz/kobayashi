import type { ChallengeStack } from "@kobayashi/protocol";
import type { Clock } from "./clock.ts";
import { WaitQueue } from "./wait-queue.ts";

/** What the user did in the browser between rounds, for the model to act on. */
export type InboxEvent =
  | { type: "briefing_submitted"; sessionId: string; researchCopied: boolean }
  | { type: "session_opened"; sessionId: string }
  | { type: "plan_accepted"; sessionId: string }
  | { type: "plan_change_requested"; sessionId: string; request: string }
  | { type: "round_start_requested"; sessionId: string; round: number }
  | { type: "kit_installed"; stack: ChallengeStack }
  | { type: "kit_skipped"; sessionId: string; stack: ChallengeStack; rounds: number[] }
  | { type: "session_ended" };

export class Inbox {
  readonly #queue: WaitQueue<InboxEvent>;

  constructor(clock: Clock) {
    this.#queue = new WaitQueue(clock);
  }

  push(event: InboxEvent): void {
    this.#queue.push(event);
  }

  /**
   * Waits, with no time limit, for the user's next action. The model costs nothing while it waits
   * (docs/adr/0002-no-idle-wakeups.md). Rejects if `signal` aborts.
   */
  async listen(signal: AbortSignal): Promise<InboxEvent> {
    return (await this.#queue.next(signal, Number.POSITIVE_INFINITY)) as InboxEvent;
  }
}
