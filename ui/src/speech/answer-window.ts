/**
 * Realistic pace: after the interviewer finishes a question, the candidate has `windowMs` to press
 * to talk. Pure state, so it can be tested without a browser; the page calls it from its events.
 */
export class AnswerWindow {
  readonly #windowMs: number;
  #openedAt: number | null = null;
  #missed = false;

  constructor(windowMs: number) {
    this.#windowMs = windowMs;
  }

  /** The interviewer finished speaking a question at `now`. */
  open(now: number): void {
    this.#openedAt = now;
    this.#missed = false;
  }

  /** The candidate pressed to talk: how long after the question, or null if no window was open. */
  start(now: number): number | null {
    const openedAt = this.#openedAt;
    this.#openedAt = null;
    return openedAt === null ? null : Math.round(now - openedAt);
  }

  /** Milliseconds left to start, or null when no window is open or it already ran out. */
  left(now: number): number | null {
    if (this.#openedAt === null || this.#missed) return null;
    return Math.max(0, this.#windowMs - (now - this.#openedAt));
  }

  /** True once, when the window runs out with no start. The delay still counts if they start later. */
  expired(now: number): boolean {
    if (this.#openedAt === null || this.#missed) return false;
    if (now - this.#openedAt < this.#windowMs) return false;
    this.#missed = true;
    return true;
  }
}
