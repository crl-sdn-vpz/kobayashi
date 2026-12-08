import type { AppState, ClientMessage, SessionSummary } from "@kobayashi/protocol";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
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

/** The first page: a welcome and three ways in, how it works, open loops, then finished stubs. */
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
  // Open loops have their own list above; the stubs are the finished ones (all, in the archive).
  const resumable = stubs.filter((st) => st.open && !st.archived);
  const shown = stubs.filter(
    (st) => st.archived === showArchive && (showArchive || !st.open) && matches(st, query),
  );
  const finished = stubs.filter((st) => !st.open && !st.archived);
  const now = new Date();
  const sections = [
    { id: "home-start", label: s.contents.start },
    { id: "home-how", label: s.contents.how },
    ...(resumable.length
      ? [{ id: "home-resume", label: s.contents.resume(resumable.length) }]
      : []),
    { id: "home-stubs", label: s.contents.stubs(finished.length) },
  ];
  const { pastHero, active } = useSections(sections.map((x) => x.id));
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ block: "start" });
  // Jumps, all in the left margin: from the welcome to the first section worth seeing, and from
  // each of those to the next. More sections later only add links to the chain.
  const targets: { id: string; text: string }[] = [
    ...(resumable.length ? [{ id: "home-resume", text: s.pointers.resume(resumable.length) }] : []),
    ...(finished.length ? [{ id: "home-stubs", text: s.pointers.stubs(finished.length) }] : []),
    ...(stubs.length === 0 ? [{ id: "home-how", text: s.pointers.how }] : []),
  ];
  const jumps = targets.map((to, i) => ({ from: targets[i - 1]?.id ?? "home-start", ...to }));
  const reach = useReach(jumps);
  const noteFrom = (from: string) => {
    const j = jumps.find((x) => x.from === from);
    return j && <JumpNote key={j.id} text={j.text} reach={reach[j.id]} onJump={() => jump(j.id)} />;
  };

  const archive = (stub: Stub, value: boolean) => {
    for (const m of stub.members)
      send({ type: "archive_session", sessionId: m.id, archived: value });
  };
  const actions = (stub: Stub) => ({
    onPractise: (questions: "same" | "new") =>
      send({ type: "practise_again", sessionId: stub.latest.id, questions }),
    onStartOver: () => onBrief(stub.latest),
    onArchive: (value: boolean) => archive(stub, value),
  });
  const ways = (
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
  ));

  return (
    <div className="home">
      <header className="home-head">
        <Logo size={56} />
        <span className="brand-word">kobayashi</span>
        <span className="muted home-issue">{s.issue}</span>
        <ClaudeStatus state={state} connected={connected} send={send} canEnd />
      </header>

      <nav
        className="home-contents"
        data-shown={pastHero}
        aria-hidden={!pastHero}
        aria-label={s.contents.label}
      >
        <Logo size={34} />
        <ol>
          {sections.map((x, i) => (
            <li key={x.id}>
              <button
                type="button"
                aria-current={active === x.id ? "location" : undefined}
                tabIndex={pastHero ? 0 : -1}
                onClick={() => jump(x.id)}
              >
                <span className="contents-num">{"①②③④"[i]}</span> {x.label}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <section className="home-hero" id="home-start">
        <div className="home-lead">
          <Overprint>{s.title}</Overprint>
          <p className="lead deal">{s.lead}</p>
          <span className="hand">{s.note}</span>
        </div>
        <div className="ways-wrap">
          <nav className="ways deal" aria-label="New interview">
            <span className="ways-title">{s.poison}</span>
            {ways}
          </nav>
          <div className="ways-kobi pop">
            <Kobi mood="idle" size={110} />
            {stubs.length === 0 && <span className="hand">{s.firstHint}</span>}
          </div>
        </div>
        {noteFrom("home-start")}
      </section>

      <section className="home-how" id="home-how" aria-labelledby="how-title">
        <h2 id="how-title" className="ink-title">
          {s.how}
        </h2>
        <ol className="how-steps">
          {s.steps.map(([title, text], i) => (
            <li key={title} className="deal" style={{ animationDelay: `${0.1 + i * 0.08}s` }}>
              <b>{title}</b>
              <span>{text}</span>
            </li>
          ))}
        </ol>
        <p className="how-needs muted">{s.needs.join(" · ")}</p>
        {noteFrom("home-how")}
      </section>

      {resumable.length > 0 && (
        <section className="home-resume" id="home-resume" aria-labelledby="resume-title">
          <div className="stubs-head">
            <h2 id="resume-title" className="ink-title">
              {s.resume}
            </h2>
            <span className="hand">{s.resumeHint}</span>
          </div>
          <ol className="resume-list">
            {resumable.map((stub) => (
              <ResumeRow
                key={stub.latest.id}
                stub={stub}
                now={now}
                onOpen={() => send({ type: "open_session", sessionId: stub.latest.id })}
                {...actions(stub)}
              />
            ))}
          </ol>
          {noteFrom("home-resume")}
        </section>
      )}

      <section className="home-stubs" id="home-stubs" aria-labelledby="stubs-title">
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
        {!showArchive && finished.length === 0 ? (
          <p className="muted">{s.empty}</p>
        ) : shown.length === 0 ? (
          <p className="muted">{s.noMatch}</p>
        ) : (
          <>
            <ol className="stubs">
              {(allDone ? shown : shown.slice(0, DONE_SHOWN)).map((stub, i) => (
                <StubCard
                  key={stub.latest.id}
                  stub={stub}
                  index={i}
                  now={now}
                  onOpen={() => send({ type: "open_session", sessionId: stub.latest.id })}
                  {...actions(stub)}
                />
              ))}
            </ol>
            {!allDone && shown.length > DONE_SHOWN && (
              <button type="button" className="link-button" onClick={() => setAllDone(true)}>
                {s.more(shown.length - DONE_SHOWN)}
              </button>
            )}
          </>
        )}
      </section>
      <footer className="home-foot muted">{s.footer}</footer>
      <button
        type="button"
        className="to-top"
        data-shown={pastHero}
        aria-hidden={!pastHero}
        tabIndex={pastHero ? 0 : -1}
        aria-label={s.topLabel}
        onClick={() => window.scrollTo({ top: 0 })}
      >
        <svg viewBox="0 0 24 28" aria-hidden="true">
          <path d="M12 25 C 11.5 18, 12.5 10, 12 3" />
          <path d="M5 10 L12 3 L19 10" />
        </svg>
      </button>
    </div>
  );
}

interface StubActions {
  onPractise: (questions: "same" | "new") => void;
  onStartOver: () => void;
  onArchive: (archived: boolean) => void;
}

/** An open loop: where it stands, and one click back into it. */
function ResumeRow({
  stub,
  now,
  onOpen,
  ...actions
}: StubActions & { stub: Stub; now: Date; onOpen: () => void }) {
  const { latest, members } = stub;
  const { done, planned } = latest.rounds;
  return (
    <li className="resume-row deal">
      <span className="resume-what">
        <b>
          {stubTitle(latest)}
          {members.length > 1 && <span className="stub-tries"> ×{members.length}</span>}
        </b>
        <span>
          {latest.company ? `${latest.role} · ` : ""}
          {latest.seniority} · {dayLabel(latest.created, now)}
        </span>
      </span>
      <span className="resume-progress">
        {planned > 0 && (
          <span className="resume-dots" aria-hidden="true">
            {Array.from({ length: planned }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: one dot per round, by position
              <span key={i} data-done={i < done} />
            ))}
          </span>
        )}
        <span>{s.rounds(done, planned)}</span>
        {latest.lastVerdict && (
          <span className="muted">
            {s.lastStamp}{" "}
            <b data-verdict={latest.lastVerdict}>{strings.verdict[latest.lastVerdict]}</b>
          </span>
        )}
      </span>
      <button type="button" className="btn primary small" onClick={onOpen}>
        {s.continue}
      </button>
      <StubMenu stub={stub} {...actions} />
    </li>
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
}: StubActions & { stub: Stub; index: number; now: Date; onOpen: () => void }) {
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
      <StubMenu
        stub={stub}
        onPractise={onPractise}
        onStartOver={onStartOver}
        onArchive={onArchive}
      />
    </li>
  );
}

/** The ⋯ menu a stub or an open loop carries: practise again, start over, archive. */
function StubMenu({ stub, onPractise, onStartOver, onArchive }: StubActions & { stub: Stub }) {
  const [menu, setMenu] = useState(false);
  const { latest } = stub;
  return (
    <>
      <button
        type="button"
        className="stub-more"
        aria-label={s.menu(stubTitle(latest))}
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
    </>
  );
}

/**
 * Whether the welcome has scrolled out of view (the contents strip and the top button then show),
 * and which section is being read: the last one whose top has passed a line near the top.
 */
function useSections(ids: string[]) {
  const [pastHero, setPastHero] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join(" ");
  // biome-ignore lint/correctness/useExhaustiveDependencies: the ids are compared through key
  useEffect(() => {
    const onScroll = () => {
      const hero = document.getElementById(ids[0] ?? "");
      setPastHero(hero ? hero.getBoundingClientRect().bottom < 80 : false);
      let current: string | null = null;
      for (const id of ids) {
        const top = document.getElementById(id)?.getBoundingClientRect().top;
        if (top !== undefined && top < window.innerHeight * 0.35) current = id;
      }
      // At the bottom of the page the last section may never reach that line: it is the one read.
      const atBottom =
        window.scrollY > 0 &&
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      setActive(atBottom ? (ids.at(-1) ?? current) : current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [key]);
  return { pastHero, active };
}

/** Where a jump note starts at the latest, above the end of its section. */
const NOTE_LIFT = 140;
/** The longest a jump's arrow gets: a far target gets a note that starts nearer to it. */
const NOTE_MAX = 300;

/**
 * How far each jump's arrow reaches: from where its note starts to its target's top, measured
 * again whenever the page's size changes (sections grow, fonts load, the window resizes).
 */
interface Reach {
  /** From the top of the note's own section. */
  top: number;
  height: number;
}

function useReach(jumps: { from: string; id: string }[]): Record<string, Reach> {
  const [reach, setReach] = useState<Record<string, Reach>>({});
  const key = jumps.map((j) => `${j.from}>${j.id}`).join(" ");
  // biome-ignore lint/correctness/useExhaustiveDependencies: the jumps are compared through key
  useLayoutEffect(() => {
    const measure = () => {
      const next: Record<string, Reach> = {};
      for (const j of jumps) {
        const from = document.getElementById(j.from)?.getBoundingClientRect();
        const to = document.getElementById(j.id)?.getBoundingClientRect();
        if (!from || !to) continue;
        const height = Math.round(
          Math.min(NOTE_MAX, Math.max(120, to.top - (from.bottom - NOTE_LIFT))),
        );
        next[j.id] = { top: Math.round(to.top - from.top - height), height };
      }
      setReach((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [key]);
  return reach;
}

/** A pencil note in the left margin, with an arrow that lands on the next section's title. */
function JumpNote({
  text,
  reach,
  onJump,
}: {
  text: string;
  reach: Reach | undefined;
  onJump: () => void;
}) {
  return (
    <button type="button" className="hand jump-note" style={reach} onClick={onJump}>
      <span className="jump-note-text">{text}</span>
      <span className="jump-arrow">
        <svg
          className="jump-line"
          viewBox="0 0 30 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M26 0 C 6 14, 4 62, 14 100" />
        </svg>
        <svg className="jump-head" viewBox="0 0 20 14" aria-hidden="true">
          <path d="M3 2 L10 12 L17 2" />
        </svg>
      </span>
    </button>
  );
}
