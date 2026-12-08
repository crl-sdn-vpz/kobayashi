import { type ClientMessage, type CurrentSession, RUNNABLE_ROUND_TYPES } from "@kobayashi/protocol";
import { clock, seconds } from "../format.ts";
import { IntegrityCard } from "../components/IntegrityCard.tsx";
import { Kobi } from "../components/Kobi.tsx";
import { strings } from "../strings.ts";
import { StartingBanner } from "./Plan.tsx";

const s = strings.debrief;

interface DebriefProps {
  current: CurrentSession;
  round: number;
  send: (message: ClientMessage) => void;
  onBack: () => void;
  startWith: (round: number, message: ClientMessage) => void;
}

export function DebriefView({ current, round, send, onBack, startWith }: DebriefProps) {
  const verdict = current.rounds[round - 1]?.verdict;
  const integrity = current.rounds[round - 1]?.integrity ?? null;
  if (!verdict) return null;
  const pass = verdict.verdict === "PASS";
  const [used, planned] = s.used(
    clock(verdict.elapsedSeconds * 1000),
    clock(verdict.plannedMinutes * 60_000),
  );
  const plan = current.plan;
  const nextIndex =
    plan?.rounds.findIndex(
      (r, i) => current.rounds[i]?.state !== "done" && RUNNABLE_ROUND_TYPES.includes(r.type),
    ) ?? -1;
  const next = nextIndex >= 0 ? plan?.rounds[nextIndex] : undefined;
  const busy = current.startingRound !== null || current.active !== null;

  return (
    <main className="page">
      <section>
        <span className="label primary">{s.header(round, verdict.title)}</span>
        <div className="verdict-row">
          <p className={pass ? "verdict pass" : "verdict rejected"}>
            {strings.verdict[verdict.verdict]}
          </p>
          <Kobi mood={pass ? "happy" : "sad"} size={130} />
        </div>
        <p className="lead">{verdict.summary}</p>
        <div className="stats">
          <div className="stat">
            <span>{used}</span>
            <span className="label">{planned}</span>
          </div>
          <div className="stat">
            <span>{verdict.signals.filter((x) => x.met).length}</span>
            <span className="label">of {verdict.signals.length} signals met</span>
          </div>
          {verdict.pace?.medianStartMs != null && (
            <div className="stat">
              <span>{seconds(verdict.pace.medianStartMs)}</span>
              <span className="label">
                {s.medianStart}
                {verdict.pace.pace === "realistic"
                  ? ` · ${s.missedStarts(verdict.pace.missedStarts)}`
                  : ""}
              </span>
            </div>
          )}
        </div>
        <p className="muted">{s.endedBy[verdict.endedBy]}</p>
        <div>
          <span className="label">{s.signals}</span>
          {verdict.signals.map((signal) => (
            <div className="signal" key={signal.id}>
              <span className={signal.met ? "label primary" : "label red"}>
                {signal.met ? s.met : s.notMet}
              </span>
              <div className="what">
                <span>
                  {signal.description}
                  {!signal.mustHave && <span className="muted"> {s.niceToHave}</span>}
                </span>
                {signal.evidence?.map((e) => (
                  <blockquote key={e.quote}>
                    “{e.quote}”{e.note && <span className="note"> · {e.note}</span>}
                  </blockquote>
                ))}
                {signal.note && <span className="note">{signal.note}</span>}
                {signal.strongAnswer && (
                  <div className="strong">
                    <span className="label primary">{s.strong}</span>
                    <p>{signal.strongAnswer}</p>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
      <aside>
        <div className="card">
          <span className="label">{next ? s.practiseBefore(nextIndex + 1) : s.practise}</span>
          <ol className="advice">
            {verdict.practiceAdvice.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ol>
        </div>
        {integrity && (
          <IntegrityCard
            report={integrity}
            sessionId={current.session.id}
            round={round}
            send={send}
          />
        )}
        <StartingBanner starting={current.startingRound} />
        {next && !busy && (
          <button
            type="button"
            className="btn primary"
            onClick={() =>
              startWith(nextIndex + 1, {
                type: "round_request",
                sessionId: current.session.id,
                round: nextIndex + 1,
              })
            }
          >
            {s.next(nextIndex + 1, next.title)}
          </button>
        )}
        {!busy && (
          <div className="stack" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn"
              onClick={() =>
                startWith(round, {
                  type: "practise_again",
                  sessionId: current.session.id,
                  questions: "new",
                  round,
                })
              }
            >
              {s.retryNew}
            </button>
            <button
              type="button"
              className="link-button"
              onClick={() =>
                startWith(round, {
                  type: "practise_again",
                  sessionId: current.session.id,
                  questions: "same",
                  round,
                })
              }
            >
              {s.retrySame}
            </button>
          </div>
        )}
        <button type="button" className="link-button" onClick={onBack}>
          {s.back}
        </button>
      </aside>
    </main>
  );
}
