import type { PlannedRound, StoredEvent, VerdictInput } from "@kobayashi/protocol";

const normalize = (text: string) =>
  text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

/** The files' contents of a runnable round's project, as logged. */
function projectTexts(files: unknown): string[] {
  if (!Array.isArray(files)) return [];
  return files.flatMap((f) =>
    f && typeof f === "object" && typeof (f as { content?: unknown }).content === "string"
      ? [(f as { content: string }).content]
      : [],
  );
}

/** A quote may skip words with "..." or "…"; every fragment must appear, in order, in one answer. */
function quoteAppearsIn(quote: string, answer: string): boolean {
  const fragments = normalize(quote)
    .replace(/^["']|["']$/g, "")
    .split(/\.\.\.|…/)
    .map((f) => f.trim())
    .filter(Boolean);
  let from = 0;
  for (const fragment of fragments) {
    const at = answer.indexOf(fragment, from);
    if (at < 0) return false;
    from = at + fragment.length;
  }
  return fragments.length > 0;
}

/**
 * Checks a verdict against the round's plan and log. Returns problems the model must fix; empty
 * means the verdict is consistent. It never decides the verdict, only that it follows the rules.
 */
export function checkVerdict(
  round: PlannedRound,
  events: StoredEvent[],
  input: VerdictInput,
): string[] {
  const problems: string[] = [];
  const planned = new Map(round.signals.map((s) => [s.id, s]));
  const seen = new Set<string>();
  // What the candidate said (answers and checkpoint explanations) and, in coding rounds, wrote.
  const answers = events
    .flatMap((e) => {
      const said = typeof e.text === "string" ? e.text : null;
      const work =
        typeof e.code === "string" ? e.code : typeof e.board === "string" ? e.board : null;
      if (e.type === "answer" || e.type === "checkpoint" || e.type === "board_checkpoint") {
        return [said, work].filter((x): x is string => x !== null);
      }
      if (e.type === "final_project") return projectTexts(e.files);
      return (e.type === "final_code" || e.type === "final_board") && work !== null ? [work] : [];
    })
    .map((text) => normalize(text));

  for (const result of input.signals) {
    if (!planned.has(result.id)) problems.push(`unknown signal "${result.id}"`);
    if (seen.has(result.id)) problems.push(`signal "${result.id}" is listed twice`);
    seen.add(result.id);
    if (result.met && result.evidence.length === 0)
      problems.push(`signal "${result.id}" is met but has no evidence`);
    for (const { quote } of result.evidence) {
      if (!answers.some((answer) => quoteAppearsIn(quote, answer))) {
        problems.push(
          `signal "${result.id}": quote not found in the candidate's answers or code: "${quote}"`,
        );
      }
    }
  }
  for (const id of planned.keys()) if (!seen.has(id)) problems.push(`signal "${id}" has no result`);

  const unmetMustHaves = input.signals
    .filter((r) => !r.met && planned.get(r.id)?.mustHave)
    .map((r) => r.id);
  const expected = unmetMustHaves.length > 0 ? "REJECTED" : "PASS";
  if (problems.length === 0 && input.verdict !== expected) {
    problems.push(
      expected === "REJECTED"
        ? `verdict must be REJECTED: unmet must-have signals ${unmetMustHaves.join(", ")}`
        : "verdict must be PASS: every must-have signal is met",
    );
  }
  return problems;
}
