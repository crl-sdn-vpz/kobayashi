import {
  FLUENT_SPEAKING_MS,
  type IntegrityReport,
  SILENT_START_MS,
  type StoredEvent,
} from "@kobayashi/protocol";

/**
 * The integrity report for the latest attempt at a round. Reported, never enforced: nothing here
 * feeds the verdict. A self-declaration made after the verdict (on the debrief) still counts.
 */
export function integrityReport(events: StoredEvent[]): IntegrityReport | null {
  const start = events.findLastIndex((e) => e.type === "round_started");
  if (start < 0) return null;
  const report: IntegrityReport = {
    focusLosses: 0,
    awayMs: 0,
    pastes: 0,
    pastedChars: 0,
    typingBursts: 0,
    silentThenFluent: 0,
    testRuns: 0,
    codeRuns: 0,
    selfDeclared: null,
  };
  for (const e of events.slice(start)) {
    if (e.type === "focus_lost") {
      report.focusLosses += 1;
      report.awayMs += Number(e.awayMs) || 0;
    } else if (e.type === "paste") {
      report.pastes += 1;
      report.pastedChars += Number(e.chars) || 0;
    } else if (e.type === "typing_burst") {
      report.typingBursts += 1;
    } else if (e.type === "tests_run") {
      report.testRuns += 1;
    } else if (e.type === "preview_run" || e.type === "script_run") {
      report.codeRuns += 1;
    } else if (e.type === "self_declared") {
      report.selfDeclared = e.noHelp === true;
    } else if (
      e.type === "answer" &&
      Number(e.startDelayMs) >= SILENT_START_MS &&
      Number(e.speakingMs) >= FLUENT_SPEAKING_MS
    ) {
      report.silentThenFluent += 1;
    }
  }
  return report;
}
