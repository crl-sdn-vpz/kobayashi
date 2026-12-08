export class RateLimiter {
  readonly #limit: number;
  readonly #windowMs: number;
  readonly #accepted = new Map<string, number[]>();

  constructor(limit: number, windowMs: number) {
    if (!Number.isInteger(limit) || limit <= 0)
      throw new RangeError("limit must be a positive integer");
    if (!Number.isInteger(windowMs) || windowMs <= 0)
      throw new RangeError("windowMs must be a positive integer");
    this.#limit = limit;
    this.#windowMs = windowMs;
  }

  allow(clientId: string, now: number): boolean {
    const times = this.#recent(clientId, now);
    if (times.length >= this.#limit) return false;
    times.push(now);
    return true;
  }

  remaining(clientId: string, now: number): number {
    return this.#limit - this.#recent(clientId, now).length;
  }

  /** The client's accepted requests still inside the window ending at `now`, oldest first. */
  #recent(clientId: string, now: number): number[] {
    const times = this.#accepted.get(clientId) ?? [];
    while (times.length > 0 && now - (times[0] as number) >= this.#windowMs) times.shift();
    this.#accepted.set(clientId, times);
    return times;
  }
}
