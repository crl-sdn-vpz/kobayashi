import { setTimeout as sleep } from "node:timers/promises";

/**
 * Time source for the round engine. `now()` is monotonic milliseconds: the wall clock drifts and
 * steps on some machines (docs/spikes/01-blocking-listen.md), so durations never use `Date`.
 */
export interface Clock {
  now(): number;
  /** Resolves after `ms`, or rejects with the signal's reason when it aborts first. */
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
}

export const systemClock: Clock = {
  now: () => performance.now(),
  sleep: async (ms, signal) => {
    await sleep(ms, undefined, { signal });
  },
};
