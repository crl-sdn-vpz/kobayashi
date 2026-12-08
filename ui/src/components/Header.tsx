import type { AppState, ClientMessage, ViewName } from "@kobayashi/protocol";
import { strings } from "../strings.ts";
import { ClaudeStatus } from "./ClaudeStatus.tsx";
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
      <ClaudeStatus state={state} connected={connected} send={send} canEnd={!current?.active} />
    </header>
  );
}
