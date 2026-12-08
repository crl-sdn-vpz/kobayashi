import { type ClientMessage, type CurrentSession, RUNNABLE_ROUND_TYPES } from "@kobayashi/protocol";
import { useState } from "react";
import { minutesTotal } from "../format.ts";
import { strings } from "../strings.ts";

const s = strings.plan;

interface PlanProps {
  current: CurrentSession;
  send: (message: ClientMessage) => void;
  onOpenDebrief: (round: number) => void;
  /** Called from the Start button's click, so the browser lets the page use the microphone and voice. */
  prepareAudio: () => Promise<boolean>;
}

export function PlanView({ current, send, onOpenDebrief, prepareAudio }: PlanProps) {
  const { session, plan, rounds, researchSaved } = current;
  const [change, setChange] = useState("");
  const [changeSent, setChangeSent] = useState(false);
  const label = s.session(session.company, session.role);

  if (!plan) {
    return (
      <main className="page">
        <section>
          <span className="label primary">{label}</span>
          <h1>{s.building}</h1>
          <ul className="steps">
            <li data-done="true">✓ {s.steps.briefing}</li>
            {session.company && (
              <li data-done={researchSaved}>
                {researchSaved ? "✓" : "…"} {s.steps.research}
              </li>
            )}
            <li data-done="false">… {s.steps.plan}</li>
          </ul>
        </section>
      </main>
    );
  }

  const done = rounds.filter((r) => r.state === "done").length;
  const total = plan.rounds.reduce((sum, r) => sum + r.minutes, 0);
  const nextIndex = plan.rounds.findIndex(
    (r, i) => rounds[i]?.state !== "done" && RUNNABLE_ROUND_TYPES.includes(r.type),
  );
  const accepted = plan.status === "accepted";

  const start = async (round: number) => {
    if (await prepareAudio()) send({ type: "round_request", sessionId: session.id, round });
  };

  return (
    <main className="page">
      <section>
        <span className="label primary">{label}</span>
        <h1>{s.title(plan.rounds.length)}</h1>
        {plan.basis && <p className="lead">{plan.basis}</p>}
        <dl className="spec">
          <dt>{s.classification}</dt>
          <dd>
            {session.role} · {session.seniority}
          </dd>
          <dt>{s.company}</dt>
          <dd>{session.company ?? "—"}</dd>
          <dt>{s.rounds}</dt>
          <dd>
            {plan.rounds.length} · {done} done
          </dd>
          <dt>{s.totalTime}</dt>
          <dd>{minutesTotal(total)}</dd>
          {plan.source && (
            <>
              <dt>{s.source}</dt>
              <dd>{s.sources[plan.source]}</dd>
            </>
          )}
        </dl>
        <ol className="rounds">
          {plan.rounds.map((round, i) => {
            const n = i + 1;
            const state = rounds[i];
            const runnable = RUNNABLE_ROUND_TYPES.includes(round.type);
            return (
              <li key={`${n}-${round.title}`}>
                <div className={i === nextIndex && accepted ? "round-line next" : "round-line"}>
                  <span className="num">{String(n).padStart(2, "0")}</span>
                  <div className="what">
                    <span>{round.title}</span>
                    <span>
                      {round.focus} · {round.type}
                    </span>
                  </div>
                  <span className="mins">{round.minutes} min</span>
                  {state?.verdict ? (
                    <button
                      type="button"
                      className={`badge ${state.verdict.verdict === "PASS" ? "pass" : "rejected"}`}
                      onClick={() => onOpenDebrief(n)}
                    >
                      {state.verdict.verdict}
                    </button>
                  ) : !runnable ? (
                    <span className="label">{s.notAvailable}</span>
                  ) : accepted && i === nextIndex && !current.active ? (
                    <button type="button" className="btn" onClick={() => start(n)}>
                      {s.start}
                    </button>
                  ) : (
                    <span className="label">{accepted ? s.upNext : ""}</span>
                  )}
                </div>
                <details>
                  <summary>
                    {s.signals} ({round.signals.length})
                  </summary>
                  <ul>
                    {round.signals.map((signal) => (
                      <li key={signal.id}>
                        {signal.description} ·{" "}
                        <strong>{signal.mustHave ? s.mustHave : s.niceToHave}</strong>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            );
          })}
        </ol>
        {accepted && <p className="muted">{s.micNote}</p>}
      </section>
      {!accepted && (
        <aside>
          <div className="card">
            <span className="label primary">{s.proposed}</span>
            <button
              type="button"
              className="btn primary"
              onClick={() => send({ type: "plan_accept", sessionId: session.id })}
            >
              {s.accept}
            </button>
            <form
              className="field small"
              onSubmit={(e) => {
                e.preventDefault();
                if (!change.trim()) return;
                send({ type: "plan_change", sessionId: session.id, request: change.trim() });
                setChange("");
                setChangeSent(true);
              }}
            >
              <label htmlFor="change">{s.changeLabel}</label>
              <textarea
                id="change"
                rows={4}
                value={change}
                onChange={(e) => {
                  setChange(e.target.value);
                  setChangeSent(false);
                }}
                placeholder={s.changePlaceholder}
              />
              <button type="submit" className="btn" disabled={!change.trim()}>
                {s.sendChange}
              </button>
              {changeSent && <p role="status">{s.changeSent}</p>}
            </form>
          </div>
        </aside>
      )}
    </main>
  );
}
