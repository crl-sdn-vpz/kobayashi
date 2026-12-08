import type { AppState, ViewName } from "@kobayashi/protocol";
import { strings } from "../strings.ts";

export function Logo() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 28 28"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <circle cx="14" cy="14" r="11" />
      <path d="M14 3v8M14 17v8M3 14h8M17 14h8" />
    </svg>
  );
}

interface HeaderProps {
  state: AppState | null;
  connected: boolean;
  view: ViewName;
  debriefRound: number | null;
  onNavigate: (view: ViewName) => void;
}

export function Header({ state, connected, view, debriefRound, onNavigate }: HeaderProps) {
  const current = state?.current ?? null;
  const enabled: Record<ViewName, boolean> = {
    briefing: true,
    plan: current !== null,
    round: current?.active != null,
    debrief: debriefRound !== null,
  };
  const status = !connected
    ? strings.connection.offline
    : state?.modelState === "listening"
      ? strings.connection.listening
      : strings.connection.working;
  return (
    <header className="topbar">
      <div className="brand" style={{ color: "var(--primary)" }}>
        <Logo />
        <span style={{ color: "var(--ink)" }}>{strings.brand}</span>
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
      <span className={connected ? "status" : "status offline"} role="status">
        {status}
      </span>
    </header>
  );
}
