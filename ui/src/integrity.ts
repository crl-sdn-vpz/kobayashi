import { BURST_CHARS, BURST_WINDOW_MS } from "@kobayashi/protocol";

/** Distinct characters a burst needs, so holding one key down (key repeat) is not a burst. */
const BURST_DISTINCT = 10;

/**
 * Watches single-character typing and reports a burst: BURST_CHARS keys within BURST_WINDOW_MS,
 * varied enough to be text. Each keystroke counts in one burst at most.
 */
export class BurstDetector {
  #keys: { at: number; char: string }[] = [];

  /** Records one typed character at `at` (ms); returns the burst it completes, if any. */
  typed(char: string, at: number): { chars: number; ms: number } | null {
    this.#keys.push({ at, char });
    while (this.#keys.length > 0 && at - (this.#keys[0]?.at ?? at) > BURST_WINDOW_MS)
      this.#keys.shift();
    if (this.#keys.length < BURST_CHARS) return null;
    if (new Set(this.#keys.map((k) => k.char)).size < BURST_DISTINCT) return null;
    const ms = Math.round(at - (this.#keys[0]?.at ?? at));
    const chars = this.#keys.length;
    this.#keys = [];
    return { chars, ms };
  }
}
