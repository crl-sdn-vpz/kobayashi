import type { AppState, ClientMessage, SessionSummary } from "@kobayashi/protocol";
import { useEffect, useMemo, useRef, useState } from "react";
import { ClaudeStatus } from "../components/ClaudeStatus.tsx";
import { Kobi, Logo } from "../components/Kobi.tsx";
import { Overprint } from "../components/Overprint.tsx";
import { dayLabel, matches, type Stub, stubTitle, toStubs } from "../sessions.ts";
import { strings } from "../strings.ts";

const s = strings.home;

/** Finished stubs shown before "show more". */
const DONE_SHOWN = 6;

interface HomeProps {
  state: AppState | null;
  connected: boolean;
  send: (message: ClientMessage) => void;
  /** Opens the brief, empty or filled from a saved session's briefing. */
  onBrief: (from: SessionSummary | null) => void;
  onWarmup: () => void;
  onPresets: () => void;
}

/** The first page: where you left off, three ways in, and every session as a ticket stub. */
export function HomeView({ state, connected, send, onBrief, onWarmup, onPresets }: HomeProps) {
  const stubs = useMemo(() => toStubs(state?.sessions ?? []), [state?.sessions]);
  const [query, setQuery] = useState("");
  const [showArchive, setShowArchive] = useState(false);
  const [allDone, setAllDone] = useState(false);
  const search = useRef<HTMLInputElement>(null);

  // "/" jumps to the search box, as on most sites with one.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing =
        e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (e.key !== "/" || typing) return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const archived = stubs.filter((st) => st.archived);
  const shown = stubs.filter((st) => st.archived === showArchive && matches(st, query));
  const open = shown.filter((st) => st.open);
  const done = shown.filter((st) => !st.open);
  const next = stubs.find((st) => st.open && !st.archived)?.latest ?? null;
  const now = new Date();

  const archive = (stub: Stub, value: boolean) => {
    for (const m of stub.members)
      send({ type: "archive_session", sessionId: m.id, archived: value });
  };
  const stubList = (list: Stub[]) => (
    <ol className="stubs">
      {list.map((stub, i) => (
        <StubCard
          key={stub.latest.id}
          stub={stub}
          index={i}
          now={now}
          onOpen={() => send({ type: "open_session", sessionId: stub.latest.id })}
          onPractise={(questions) =>
            send({ type: "practise_again", sessionId: stub.latest.id, questions })
          }
          onStartOver={() => onBrief(stub.latest)}
          onArchive={(value) => archive(stub, value)}
        />
      ))}
    </ol>
  );

  return (
    <div className="home">
      <header className="home-head">
        <Logo size={56} />
        <span className="brand-word">kobayashi</span>
        <span className="muted home-issue">{s.issue}</span>
        <ClaudeStatus state={state} connected={connected} send={send} canEnd />
      </header>

      <section className="home-hero">
        <div className="home-lead">
          {next ? (
            <>
              <Overprint>
                {next.rounds.planned > 0 ? s.waiting(next.rounds.done + 1) : s.planWaiting}
              </Overprint>
              <p className="lead deal">
                {s.continueLead(
                  next.company ? `${next.company} · ${next.role}` : next.role,
                  next.rounds.done,
                  next.rounds.planned,
                )}
              </p>
              <div className="row" style={{ gap: 28 }}>
                <button
                  type="button"
                  className="btn primary deal"
                  onClick={() => send({ type: "open_session", sessionId: next.id })}
                >
                  {s.continue}
                </button>
                <span className="hand">{s.note}</span>
              </div>
            </>
          ) : (
            <>
              <Overprint>{s.firstTitle}</Overprint>
              <p className="lead deal">{s.firstLead}</p>
            </>
          )}
        </div>
        <div className="ways-wrap">
          <nav className="ways deal" aria-label="New interview">
            <span className="ways-title">{s.poison}</span>
            {(
              [
                [s.warmup, onWarmup],
                ...(state?.presets.length ? [[s.presets, onPresets] as const] : []),
                [s.jobPost, () => onBrief(null)],
              ] as const
            ).map(([[title, help], open]) => (
              <button key={title} type="button" className="way" onClick={open}>
                <span>{title}</span>
                <span>{help}</span>
              </button>
            ))}
          </nav>
          <div className="ways-kobi pop">
            <Kobi mood="idle" size={110} />
            {stubs.length === 0 && <span className="hand">{s.firstHint}</span>}
          </div>
        </div>
      </section>

      <section className="home-stubs" aria-labelledby="stubs-title">
        <div className="stubs-head">
          <h2 id="stubs-title" className="ink-title">
            {showArchive ? s.archiveTitle : s.stubs}
          </h2>
          {!showArchive && <span className="hand">{s.stubsHint}</span>}
          <input
            ref={search}
            className="search"
            type="search"
            aria-label={s.search}
            placeholder={s.search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {(archived.length > 0 || showArchive) && (
            <button
              type="button"
              className="link-button"
              onClick={() => setShowArchive(!showArchive)}
            >
              {showArchive ? s.backToStubs : s.archive(archived.length)}
            </button>
          )}
        </div>
        {stubs.length === 0 ? (
          <p className="muted">{s.empty}</p>
        ) : shown.length === 0 ? (
          <p className="muted">{s.noMatch}</p>
        ) : (
          <>
            {open.length > 0 && (
              <>
                <span className="label">{s.open}</span>
                {stubList(open)}
              </>
            )}
            {done.length > 0 && (
              <>
                <span className="label">{s.done}</span>
                {stubList(allDone ? done : done.slice(0, DONE_SHOWN))}
                {!allDone && done.length > DONE_SHOWN && (
                  <button type="button" className="link-button" onClick={() => setAllDone(true)}>
                    {s.more(done.length - DONE_SHOWN)}
                  </button>
                )}
              </>
            )}
          </>
        )}
      </section>
      <footer className="home-foot muted">{s.footer}</footer>
    </div>
  );
}

function StubCard({
  stub,
  index,
  now,
  onOpen,
  onPractise,
  onStartOver,
  onArchive,
}: {
  stub: Stub;
  index: number;
  now: Date;
  onOpen: () => void;
  onPractise: (questions: "same" | "new") => void;
  onStartOver: () => void;
  onArchive: (archived: boolean) => void;
}) {
  const [menu, setMenu] = useState(false);
  const { latest, members } = stub;
  const name = stubTitle(latest);
  const verdict = latest.lastVerdict;
  // A slight, fixed tilt per position, like stubs dropped on a table.
  const tilt = [-2, 1.5, -1, 2, -1.5, 1][index % 6];
  return (
    <li
      className="stub deal"
      style={{ rotate: `${tilt}deg`, animationDelay: `${0.1 + index * 0.06}s` }}
    >
      <button type="button" className="stub-open" onClick={onOpen}>
        <span className="stub-admit">
          {s.admit} · {dayLabel(latest.created, now)}
        </span>
        <span className="stub-name">
          {name}
          {members.length > 1 && <span className="stub-tries"> ×{members.length}</span>}
        </span>
        <span>{latest.company ? latest.role : latest.seniority}</span>
        <span className="stub-rounds">{s.rounds(latest.rounds.done, latest.rounds.planned)}</span>
        {members.length > 1 && <span className="visually-hidden">{s.tries(members.length)}</span>}
      </button>
      {verdict && (
        <span className="stamp" data-verdict={verdict}>
          {strings.verdict[verdict]}
        </span>
      )}
      <button
        type="button"
        className="stub-more"
        aria-label={s.menu(name)}
        aria-expanded={menu}
        onClick={() => setMenu(!menu)}
      >
        ⋯
      </button>
      {menu && (
        <div className="menu pop" role="menu">
          {latest.rounds.planned > 0 && (
            <>
              <button type="button" role="menuitem" onClick={() => onPractise("same")}>
                {s.practiseSame}
              </button>
              <button type="button" role="menuitem" onClick={() => onPractise("new")}>
                {s.practiseNew}
              </button>
            </>
          )}
          {latest.briefing && (
            <button type="button" role="menuitem" onClick={onStartOver}>
              {s.startOver}
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenu(false);
              onArchive(!stub.archived);
            }}
          >
            {stub.archived ? s.restore : s.archiveIt}
          </button>
        </div>
      )}
    </li>
  );
}
