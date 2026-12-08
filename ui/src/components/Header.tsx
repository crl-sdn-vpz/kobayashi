import type { AppState, ClientMessage, CurrentSession } from "@kobayashi/protocol";
import { useState } from "react";
import { strings } from "../strings.ts";
import { ClaudeStatus } from "./ClaudeStatus.tsx";
import { Logo } from "./Kobi.tsx";

const s = strings.header;

interface HeaderProps {
  state: AppState | null;
  connected: boolean;
  send: (message: ClientMessage) => void;
  onHome: () => void;
  /** The open session, for the breadcrumb, round steps and actions; null on the brief. */
  session: {
    current: CurrentSession;
    /** Where in the session the page is, e.g. "your loop" or "round 2 · verdict". */
    where: string;
    /** The round the page shows, if any. */
    round: number | null;
    onPlan: () => void;
    onDebrief: (round: number) => void;
    onStartOver: () => void;
  } | null;
}

/** The page's header. In a session it owns that session: where you are, its rounds, its actions. */
export function Header({ state, connected, send, onHome, session }: HeaderProps) {
  const [menu, setMenu] = useState(false);
  const current = session?.current ?? null;
  const busy = current ? current.startingRound !== null || current.active !== null : true;
  const act = (action: () => void) => () => {
    setMenu(false);
    action();
  };
  return (
    <header className="topbar">
      <button type="button" className="brand" onClick={onHome} aria-label={s.home}>
        <Logo />
      </button>
      {session && current ? (
        <>
          <nav className="crumbs" aria-label={s.where}>
            <button type="button" className="link-button" onClick={onHome}>
              {s.stubs}
            </button>
            <span aria-hidden="true">/</span>
            <button type="button" className="link-button strong-link" onClick={session.onPlan}>
              {current.session.company
                ? `${current.session.company} · ${current.session.role}`
                : current.session.role}
            </button>
            <span aria-hidden="true">/</span>
            <span>{session.where}</span>
          </nav>
          {current.plan && (
            <ol className="steps-row" aria-label={s.rounds}>
              {current.plan.rounds.map((round, i) => {
                const n = i + 1;
                const verdict = current.rounds[i]?.verdict?.verdict;
                return (
                  <li key={`${n}-${round.title}`}>
                    <button
                      type="button"
                      data-state={verdict ?? "todo"}
                      aria-current={session.round === n ? "step" : undefined}
                      title={round.title}
                      onClick={() => (verdict ? session.onDebrief(n) : session.onPlan())}
                    >
                      {n} {s.short[round.type]}
                      {verdict && ` ${verdict === "PASS" ? "✓" : "✕"}`}
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
          <div className="session-menu">
            <button
              type="button"
              className="stub-more"
              aria-label={s.actions}
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              ⋯
            </button>
            {menu && (
              <div className="menu pop" role="menu">
                {current.plan?.status === "accepted" && !busy && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={act(() =>
                        send({
                          type: "practise_again",
                          sessionId: current.session.id,
                          questions: "same",
                        }),
                      )}
                    >
                      {strings.home.practiseSame}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={act(() =>
                        send({
                          type: "practise_again",
                          sessionId: current.session.id,
                          questions: "new",
                        }),
                      )}
                    >
                      {strings.home.practiseNew}
                    </button>
                  </>
                )}
                {current.briefing && (
                  <button type="button" role="menuitem" onClick={act(session.onStartOver)}>
                    {strings.home.startOver}
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={act(() => {
                    send({
                      type: "archive_session",
                      sessionId: current.session.id,
                      archived: true,
                    });
                    onHome();
                  })}
                >
                  {strings.home.archiveIt}
                </button>
              </div>
            )}
          </div>
        </>
      ) : (
        <span className="brand-word">kobayashi</span>
      )}
      <ClaudeStatus state={state} connected={connected} send={send} canEnd={!current?.active} />
    </header>
  );
}
