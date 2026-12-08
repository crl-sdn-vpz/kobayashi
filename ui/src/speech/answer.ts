import type { Alternative } from "@kobayashi/protocol";

/** One push-to-talk segment: each recognized phrase with its readings, best first. */
export interface Segment {
  phrases: Alternative[][];
  speakingMs: number;
}

export interface AssembledAnswer {
  text: string;
  alternatives: Alternative[];
  speakingMs: number;
}

const MAX_ALTERNATIVES = 3;

/**
 * Joins the segments of one answer. `text` uses every phrase's best reading. Alternative k swaps
 * in the k-th reading wherever the recognizer gave one, so the model sees other plausible readings
 * of the whole answer. Confidence is the mean over phrases.
 */
export function assembleAnswer(segments: Segment[]): AssembledAnswer | null {
  const phrases = segments
    .flatMap((s) => s.phrases)
    .filter((p) => p.length > 0 && p[0]?.text.trim());
  if (phrases.length === 0) return null;
  const join = (k: number) => {
    const picked = phrases.map((p) => p[Math.min(k, p.length - 1)] as Alternative);
    return {
      text: picked
        .map((a) => a.text.trim())
        .join(" ")
        .replace(/\s+/g, " "),
      confidence: picked.reduce((sum, a) => sum + a.confidence, 0) / picked.length,
    };
  };
  const best = join(0);
  const alternatives: Alternative[] = [];
  const most = Math.max(...phrases.map((p) => p.length));
  for (let k = 1; k < Math.min(most, MAX_ALTERNATIVES + 1); k++) {
    const alt = join(k);
    if (alt.text !== best.text && !alternatives.some((a) => a.text === alt.text))
      alternatives.push(alt);
  }
  return {
    text: best.text,
    alternatives,
    speakingMs: Math.round(segments.reduce((sum, s) => sum + s.speakingMs, 0)),
  };
}
