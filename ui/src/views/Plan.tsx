import {
  type AppState,
  type ClientMessage,
  type CurrentSession,
  RUNNABLE_ROUND_TYPES,
} from "@kobayashi/protocol";
import { useEffect, useRef, useState } from "react";
import { clock, minutesTotal } from "../format.ts";
import { PractiseAgain } from "../components/PractiseAgain.tsx";
import { PrepAside } from "../components/PrepAside.tsx";
import { strings } from "../strings.ts";

const s = strings.plan;

interface PlanProps {
  current: CurrentSession;
  modelState: AppState["modelState"];
  send: (message: ClientMessage) => void;
  onOpenDebrief: (round: number) => void;
  /** Asks for the microphone (from the click, so the browser allows it), then sends `message`. */
  startWith: (round: number, message: ClientMessage) => void;
  /** The round waiting for microphone permission, if any. */
  micFor: number | null;
}

export function PlanView({
  current,
  modelState,
  send,
  onOpenDebrief,
  startWith,
  micFor,
}: PlanProps) {
  const { session, plan, rounds, researchSaved } = current;
  const [change, setChange] = useState("");
  const [changeSent, setChangeSent] = useState(false);
  const label = s.session(session.company, session.role);
  // A revised plan replaces the old one: the request is answered.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the plan changes
  useEffect(() => setChangeSent(false), [plan]);

  if (!plan) {
    return (
      <Building
        label={label}
        hasCompany={session.company !== null}
        researchSaved={researchSaved}
        working={modelState === "working"}
      />
    );
  }

  const done = rounds.filter((r) => r.state === "done").length;
  const total = plan.rounds.reduce((sum, r) => sum + r.minutes, 0);
  const nextIndex = plan.rounds.findIndex(
    (r, i) => rounds[i]?.state !== "done" && RUNNABLE_ROUND_TYPES.includes(r.type),
  );
  const accepted = plan.status === "accepted";

  const starting = current.startingRound;
  const busy = micFor !== null || starting !== null || current.active !== null;
  const start = (round: number) =>
    startWith(round, { type: "round_request", sessionId: session.id, round });

  return (
    <main className="page">
      <section>
        <span className="label primary">{label}</span>
        <h1>{s.title(plan.rounds.length)}</h1>
        <StartingBanner micFor={micFor} starting={starting} />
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
              <li
                key={`${n}-${round.title}`}
                className={i === nextIndex && accepted ? "next" : undefined}
              >
                <div className="round-line">
                  <span className="num">{String(n).padStart(2, "0")}</span>
                  <div className="what">
                    <span>{round.title}</span>
                    <span>
                      {round.focus} · {round.type}
                      {round.stack && ` · ${s.stacks[round.stack]}`}
                      {accepted && state?.state === "not_started" && state.challenge && (
                        <span className="label challenge-status">
                          {" "}
                          · {s.challenge[state.challenge]}
                        </span>
                      )}
                    </span>
                  </div>
                  <span className="mins">{round.minutes} min</span>
                  {state?.verdict ? (
                    <div className="row round-actions">
                      <button
                        type="button"
                        className={`badge ${state.verdict.verdict === "PASS" ? "pass" : "rejected"}`}
                        onClick={() => onOpenDebrief(n)}
                      >
                        {state.verdict.verdict}
                      </button>
                      {runnable && !busy && (
                        <PractiseAgain
                          label={strings.practise.round}
                          onPick={(questions) =>
                            startWith(n, {
                              type: "practise_again",
                              sessionId: session.id,
                              questions,
                              round: n,
                            })
                          }
                        />
                      )}
                    </div>
                  ) : !runnable ? (
                    <span className="label">{s.notAvailable}</span>
                  ) : !accepted ? (
                    <span />
                  ) : micFor === n || starting === n ? (
                    <span className="btn working-line" aria-live="polite">
                      <span className="spinner" aria-hidden="true" />
                      {micFor === n ? strings.starting.micButton : strings.starting.button}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className={i === nextIndex ? "btn" : "btn quiet"}
                      disabled={busy}
                      onClick={() => start(n)}
                    >
                      {s.start}
                    </button>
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
        {done > 0 && !busy && (
          <div className="row" title={strings.practise.loopHelp}>
            <PractiseAgain
              label={strings.practise.loop}
              onPick={(questions) =>
                send({ type: "practise_again", sessionId: session.id, questions })
              }
            />
          </div>
        )}
      </section>
      {accepted && (
        <PrepAside current={current} nextIndex={nextIndex} busy={busy} startWith={startWith} />
      )}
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
              {changeSent && (
                <p role="status" className="working-line">
                  <span className="spinner" aria-hidden="true" />
                  {modelState === "working" ? s.revising : s.changeSent}
                </p>
              )}
            </form>
          </div>
        </aside>
      )}
    </main>
  );
}

interface BuildingProps {
  label: string;
  hasCompany: boolean;
  researchSaved: boolean;
  working: boolean;
}

/** While Claude builds the plan: the steps the server can see, elapsed time and a running log. */
function Building({ label, hasCompany, researchSaved, working }: BuildingProps) {
  const startedAt = useRef(performance.now());
  const [now, setNow] = useState(() => performance.now());
  const [log, setLog] = useState<{ at: number; text: string }[]>([
    { at: 0, text: s.steps.briefing },
  ]);
  useEffect(() => {
    const id = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const addLog = (text: string) =>
    setLog((entries) => [...entries, { at: performance.now() - startedAt.current, text }]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: log each change once
  useEffect(() => {
    if (researchSaved) addLog(s.stepsDone.research);
  }, [researchSaved]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: log each change once
  useEffect(() => {
    addLog(working ? "Claude is working" : "Claude is waiting");
  }, [working]);

  const steps = [
    { key: "briefing", text: s.steps.briefing, done: true },
    ...(hasCompany
      ? [
          {
            key: "research",
            text: researchSaved ? s.stepsDone.research : s.steps.research,
            done: researchSaved,
          },
        ]
      : []),
    { key: "plan", text: s.steps.plan, done: false },
  ];
  const currentStep = steps.findIndex((step) => !step.done);

  return (
    <main className="page">
      <section>
        <span className="label primary">{label}</span>
        <h1 className="building">{s.building}</h1>
        <p className="lead">{s.buildingLead}</p>
        <ul className="steps">
          {steps.map((step, i) => (
            <li
              key={step.key}
              data-state={step.done ? "done" : i === currentStep ? "current" : "todo"}
            >
              {step.done ? (
                <span className="check">✓</span>
              ) : i === currentStep ? (
                <span className="spinner" aria-hidden="true" />
              ) : (
                <span className="check">·</span>
              )}
              {step.text}
            </li>
          ))}
        </ul>
        <div className="indeterminate" aria-hidden="true">
          <div />
        </div>
      </section>
      <aside>
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="label">{s.elapsed}</span>
            <span className="elapsed">{clock(now - startedAt.current)}</span>
          </div>
          <span className="label">{s.activity}</span>
          <ol className="activity" aria-live="polite">
            {log.map((entry) => (
              <li key={`${entry.at}-${entry.text}`}>
                <span className="muted">{clock(entry.at)}</span> {entry.text}
              </li>
            ))}
          </ol>
        </div>
      </aside>
    </main>
  );
}

/** Shown from the click on Start until the round opens, so the wait is never silent. */
export function StartingBanner({
  micFor,
  starting,
}: {
  micFor: number | null;
  starting: number | null;
}) {
  if (micFor === null && starting === null) return null;
  return (
    <p className="starting-banner" role="status">
      <span className="spinner" aria-hidden="true" />
      {micFor !== null ? strings.starting.mic(micFor) : strings.starting.round(starting as number)}
    </p>
  );
}
