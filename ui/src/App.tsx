import type { ClientMessage, SessionSummary, ViewName } from "@kobayashi/protocol";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Header } from "./components/Header.tsx";
import { useServer } from "./connection.ts";
import { Speaker } from "./speech/speaker.ts";
import { strings } from "./strings.ts";
import { WarmupView } from "./views/Warmup.tsx";
import { BriefingView } from "./views/Briefing.tsx";
import { DebriefView } from "./views/Debrief.tsx";
import { HomeView } from "./views/Home.tsx";
import { LobbyView } from "./views/Lobby.tsx";
import { PresetsView } from "./views/Presets.tsx";
import { StartingView } from "./views/Starting.tsx";
import { PlanView } from "./views/Plan.tsx";
import { RoundView } from "./views/Round.tsx";

export function App() {
  const { state, receivedAt, connected, shutdown, error, send, onSpeak } = useServer();
  const speaker = useMemo(() => new Speaker(), []);
  const [view, setView] = useState<ViewName>("briefing");
  const [debriefRound, setDebriefRound] = useState<number | null>(null);
  // On the briefing view: the home page (null), the warm-up, or the brief (empty or from a session).
  const [brief, setBrief] = useState<
    { kind: "brief"; from: SessionSummary | null } | { kind: "warmup" } | { kind: "presets" } | null
  >(null);
  // The round about to start: the lobby checks the microphone, then sends the request.
  const [lobby, setLobby] = useState<{ round: number; message: ClientMessage } | null>(null);
  // Set when the user leaves a loading round's page for the plan; cleared once it opens or fails.
  const [hideStarting, setHideStarting] = useState(false);
  const startingRound = state?.current?.startingRound ?? null;
  useEffect(() => {
    if (startingRound === null) setHideStarting(false);
  }, [startingRound]);

  // Follow the server whenever it asks for a view (a new seq); otherwise the tabs are the user's.
  const seq = state?.view.seq ?? 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: react to a new request (seq) only
  useEffect(() => {
    if (!state) return;
    setView(state.view.name);
    setBrief(null);
    if (state.view.name === "debrief") setDebriefRound(state.view.round);
  }, [seq]);

  useEffect(() => onSpeak((text) => speaker.say(text)), [onSpeak, speaker]);

  const startWith = useCallback(
    (round: number, message: ClientMessage) => setLobby({ round, message }),
    [],
  );

  const openDebrief = useCallback((round: number) => {
    setDebriefRound(round);
    setView("debrief");
  }, []);

  if (shutdown) {
    speaker.cancel();
    return (
      <div className="app">
        <main className="page">
          <section>
            <span className="label primary">{strings.brand}</span>
            <h1>{strings.connection.shutdownTitle}</h1>
            <p className="lead">{strings.connection.shutdownLead}</p>
          </section>
        </main>
      </div>
    );
  }

  const current = state?.current ?? null;
  // The round a debrief shows: the one asked for, else the last with a verdict (the server may ask
  // for the debrief without naming one); a debrief without a verdict falls back to the plan.
  const debriefShown =
    debriefRound ?? current?.rounds.findLast((r) => r.verdict !== null)?.round ?? null;
  const showDebrief =
    view === "debrief" &&
    debriefShown !== null &&
    current?.rounds[debriefShown - 1]?.verdict != null;
  const goHome = () => {
    setView("briefing");
    setBrief(null);
  };
  let body = null;
  if (lobby && current && !current.active) {
    body = (
      <LobbyView
        round={lobby.round}
        planned={current.plan?.rounds[lobby.round - 1] ?? null}
        message={lobby.message}
        send={send}
        onCancel={() => setLobby(null)}
      />
    );
  } else if (current && startingRound !== null && !current.active && !hideStarting) {
    body = (
      <StartingView
        round={startingRound}
        planned={current.plan?.rounds[startingRound - 1] ?? null}
        onHide={() => {
          setHideStarting(true);
          setView("plan");
        }}
      />
    );
  } else if (view === "round" && current?.active) {
    body = (
      <RoundView
        active={current.active}
        modelState={state?.modelState ?? "working"}
        receivedAt={receivedAt}
        speaker={speaker}
        send={send}
      />
    );
  } else if (showDebrief && current && debriefShown !== null) {
    body = (
      <DebriefView
        current={current}
        round={debriefShown}
        send={send}
        onBack={() => setView("plan")}
        startWith={startWith}
      />
    );
  } else if (view !== "briefing" && current) {
    body = (
      <PlanView
        current={current}
        modelState={state?.modelState ?? "working"}
        kits={state?.kits ?? []}
        send={send}
        onOpenDebrief={openDebrief}
        startWith={startWith}
      />
    );
  } else if (brief?.kind === "presets") {
    body = <PresetsView presets={state?.presets ?? []} send={send} onBack={() => setBrief(null)} />;
  } else if (brief?.kind === "warmup") {
    body = <WarmupView send={send} onBack={() => setBrief(null)} />;
  } else if (brief) {
    body = <BriefingView from={brief.from} send={send} onBack={() => setBrief(null)} />;
  } else {
    body = (
      <HomeView
        state={state}
        connected={connected}
        send={send}
        onBrief={(from) => {
          setView("briefing");
          setBrief({ kind: "brief", from });
          window.scrollTo({ top: 0 });
        }}
        onWarmup={() => {
          setBrief({ kind: "warmup" });
          window.scrollTo({ top: 0 });
        }}
        onPresets={() => {
          setBrief({ kind: "presets" });
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }
  const home = view === "briefing" && !brief && !lobby;
  const loading = startingRound !== null && !current?.active && !hideStarting;

  return (
    <div className="app">
      {!(view === "round" && current?.active) && !home && !lobby && !loading && (
        <Header
          state={state}
          connected={connected}
          send={send}
          onHome={goHome}
          session={
            view !== "briefing" && current
              ? {
                  current,
                  where: showDebrief
                    ? strings.header.verdict(debriefShown ?? 0)
                    : strings.header.loop,
                  round: showDebrief ? debriefShown : null,
                  onPlan: () => setView("plan"),
                  onDebrief: openDebrief,
                  onStartOver: () => {
                    setView("briefing");
                    setBrief({
                      kind: "brief",
                      from: state?.sessions.find((x) => x.id === current.session.id) ?? null,
                    });
                  },
                }
              : null
          }
        />
      )}
      {state?.modelState === "stopped" && (
        <p className="notice" role="status">
          {strings.connection.ended}
        </p>
      )}
      {error && (
        <p className="toast" role="alert">
          {error}
        </p>
      )}
      <div className="view" key={home ? "home" : loading ? "starting" : view}>
        {body}
      </div>
    </div>
  );
}
