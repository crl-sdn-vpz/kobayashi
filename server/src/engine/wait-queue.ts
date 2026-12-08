import type { Clock } from "./clock.ts";

/** Node timers overflow past 2^31 - 1 ms; longer waits sleep in steps. */
const MAX_SLEEP_MS = 2 ** 31 - 1;

/**
 * A queue a caller can wait on. An item leaves the queue only when `next` returns it, so a
 * cancelled wait loses nothing.
 */
export class WaitQueue<T> {
  readonly #clock: Clock;
  readonly #items: T[] = [];
  readonly #wakers = new Set<() => void>();

  constructor(clock: Clock) {
    this.#clock = clock;
  }

  push(item: T): void {
    this.#items.push(item);
    for (const wake of this.#wakers) wake();
  }

  /**
   * The next item, or null after `ms` with none (`Infinity` waits until an item arrives). Rejects
   * if `signal` aborts first.
   */
  async next(signal: AbortSignal, ms: number): Promise<T | null> {
    const until = this.#clock.now() + ms;
    for (;;) {
      signal.throwIfAborted();
      if (this.#items.length > 0) return this.#items.shift() as T;
      const left = until - this.#clock.now();
      if (left <= 0) return null;
      await this.#wait(Math.min(left, MAX_SLEEP_MS), signal);
    }
  }

  async #wait(ms: number, signal: AbortSignal): Promise<void> {
    const wait = new AbortController();
    const wake = () => wait.abort();
    this.#wakers.add(wake);
    signal.addEventListener("abort", wake, { once: true });
    try {
      await this.#clock.sleep(ms, wait.signal);
    } catch {
      // Woken early by an arrival or by the caller's signal; `next` re-checks both.
    } finally {
      this.#wakers.delete(wake);
      signal.removeEventListener("abort", wake);
    }
  }
}
