import {
  type AppState,
  type ClientMessage,
  type ChallengeStack,
  type CurrentSession,
  type KitView,
  RUNNABLE_ROUND_TYPES,
} from "@kobayashi/protocol";
import { useEffect, useRef, useState } from "react";
import { Overprint } from "../components/Overprint.tsx";
import { PractiseAgain } from "../components/PractiseAgain.tsx";
import { PrepAside } from "../components/PrepAside.tsx";
import { clock, minutesTotal } from "../format.ts";
import { strings } from "../strings.ts";

const s = strings.plan;

interface PlanProps {
  current: CurrentSession;
  modelState: AppState["modelState"];
  /** The challenge kits on this machine (docs/adr/0009). */
  kits: KitView[];
  send: (message: ClientMessage) => void;
  onOpenDebrief: (round: number) => void;
  /** Asks for the microphone (from the click, so the browser allows it), then sends `message`. */
  startWith: (round: number, message: ClientMessage) => void;
  /** The round waiting for microphone permission, if any. */
}

export function PlanView({ current, modelState, kits, send, onOpenDebrief, startWith }: PlanProps) {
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
  const busy = starting !== null || current.active !== null;
  const start = (round: number) =>
    startWith(round, { type: "round_request", sessionId: session.id, round });
  // Stacks whose kit is not installed, with the rounds not started yet that need them.
  const kitNeeds = kits.flatMap((kit) => {
    const numbers = plan.rounds.flatMap((r, i) =>
      r.stack === kit.stack && rounds[i]?.state === "not_started" ? [i + 1] : [],
    );
    return kit.state !== "ready" && numbers.length > 0 ? [{ kit, rounds: numbers }] : [];
  });
  const waitsForKit = (stack: ChallengeStack | undefined) =>
    stack !== undefined && kitNeeds.some((need) => need.kit.stack === stack);

  return (
    <main className="page">
      <section>
        <Overprint>{s.title(plan.rounds.length)}</Overprint>
        <StartingBanner starting={starting} />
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
        {kitNeeds.map(({ kit, rounds: numbers }) => (
          <KitNotice
            key={kit.stack}
            kit={kit}
            rounds={numbers}
            onInstall={() => send({ type: "kit_install", stack: kit.stack })}
            onSkip={() => send({ type: "kit_skip", sessionId: session.id, stack: kit.stack })}
          />
        ))}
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
                      {accepted &&
                        state?.state === "not_started" &&
                        state.challenge &&
                        !waitsForKit(round.stack) && (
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
                        className="stamp-button"
                        data-verdict={state.verdict.verdict}
                        onClick={() => onOpenDebrief(n)}
                      >
                        {strings.verdict[state.verdict.verdict]}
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
                  ) : starting === n ? (
                    <span className="btn working-line" aria-live="polite">
                      <span className="spinner" aria-hidden="true" />
                      {strings.starting.button}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className={i === nextIndex ? "btn" : "btn quiet"}
                      disabled={busy || waitsForKit(round.stack)}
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

interface KitNoticeProps {
  kit: KitView;
  rounds: number[];
  onInstall: () => void;
  onSkip: () => void;
}

/** Asks before downloading a stack's kit: the user installs it or runs its rounds without tests. */
function KitNotice({ kit, rounds, onInstall, onSkip }: KitNoticeProps) {
  const name = s.stacks[kit.stack];
  return (
    <section className="card kit-notice" aria-label={s.kit.title(name)}>
      <span className="label primary">{s.kit.title(name)}</span>
      <p>{s.kit.body(s.kit.rounds(rounds), name, kit.approxMb, s.kit.source(kit.stack))}</p>
      {kit.state === "failed" && <p role="alert">{s.kit.failed(kit.error)}</p>}
      {kit.state === "installing" ? (
        <p role="status" className="working-line">
          <span className="spinner" aria-hidden="true" />
          {s.kit.installing(name)}
        </p>
      ) : (
        <div className="row">
          <button type="button" className="btn primary" onClick={onInstall}>
            {kit.state === "failed" ? s.kit.retry : s.kit.install}
          </button>
          <button type="button" className="btn quiet" title={s.kit.skipHelp} onClick={onSkip}>
            {s.kit.skip}
          </button>
        </div>
      )}
    </section>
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
export function StartingBanner({ starting }: { starting: number | null }) {
  if (starting === null) return null;
  return (
    <p className="starting-banner" role="status">
      <span className="spinner" aria-hidden="true" />
      {strings.starting.round(starting)}
    </p>
  );
}
