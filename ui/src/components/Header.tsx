import type { AppState, ClientMessage, ViewName } from "@kobayashi/protocol";
import { strings } from "../strings.ts";
import { Logo } from "./Kobi.tsx";

interface HeaderProps {
  state: AppState | null;
  connected: boolean;
  view: ViewName;
  debriefRound: number | null;
  onNavigate: (view: ViewName) => void;
  send: (message: ClientMessage) => void;
}

export function Header({ state, connected, view, debriefRound, onNavigate, send }: HeaderProps) {
  const current = state?.current ?? null;
  const enabled: Record<ViewName, boolean> = {
    briefing: true,
    plan: current !== null,
    round: current?.active != null,
    debrief: debriefRound !== null,
  };
  const modelState = connected ? (state?.modelState ?? "working") : "offline";
  return (
    <header className="topbar">
      <div className="brand">
        <Logo />
        <span style={{ color: "var(--primary)" }}>{strings.brand}</span>
      </div>
      <nav className="nav" aria-label="Simulator">
        {(Object.keys(strings.nav) as ViewName[]).map((name) => (
          <button
            key={name}
            type="button"
            disabled={!enabled[name]}
            aria-current={view === name ? "page" : undefined}
            onClick={() => onNavigate(name)}
          >
            {strings.nav[name]}
          </button>
        ))}
      </nav>
      <div className="row status-area">
        <span className="status" data-state={modelState} role="status">
          <span className="dot" aria-hidden="true" />
          {strings.connection[modelState]}
        </span>
        {state && (
          <span className="turns" title={strings.connection.turnsHelp}>
            {strings.connection.turns(state.claudeTurns)} ⓘ
          </span>
        )}
        {connected && state?.modelState !== "stopped" && !current?.active && (
          <button
            type="button"
            className="btn small"
            onClick={() => {
              const confirmText = state?.appMode
                ? strings.connection.endAppConfirm
                : strings.connection.endSessionConfirm;
              if (window.confirm(confirmText)) send({ type: "end_session" });
            }}
          >
            {strings.connection.endSession}
          </button>
        )}
      </div>
    </header>
  );
}
