import type { ClientMessage, IntegrityReport } from "@kobayashi/protocol";
import { strings } from "../strings.ts";
import { SelfDeclaration } from "../views/Round.tsx";

const s = strings.integrity;

/** The debrief's integrity report: what the page noticed, plus the candidate's own statement. */
export function IntegrityCard({
  report,
  sessionId,
  round,
  send,
}: {
  report: IntegrityReport;
  sessionId: string;
  round: number;
  send: (message: ClientMessage) => void;
}) {
  return (
    <div className="card plain">
      <span className="label">{s.title}</span>
      <ul className="integrity-list">
        <li>{s.focus(report.focusLosses, report.awayMs)}</li>
        <li>{s.pastes(report.pastes, report.pastedChars)}</li>
        {report.typingBursts > 0 && <li>{s.bursts(report.typingBursts)}</li>}
        {report.silentThenFluent > 0 && <li>{s.silent(report.silentThenFluent)}</li>}
        {(report.testRuns > 0 || report.previewRuns > 0) && (
          <li>{s.runs(report.testRuns, report.previewRuns)}</li>
        )}
        <li>{report.selfDeclared ? s.declared : s.notDeclared}</li>
      </ul>
      {!report.selfDeclared && (
        <SelfDeclaration sessionId={sessionId} round={round} declared={null} send={send} />
      )}
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        {s.note}
      </p>
    </div>
  );
}
