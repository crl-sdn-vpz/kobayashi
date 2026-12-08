import type { ClientMessage, ViewName } from "@kobayashi/protocol";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Header } from "./components/Header.tsx";
import { useServer } from "./connection.ts";
import { Speaker } from "./speech/speaker.ts";
import { BriefingView } from "./views/Briefing.tsx";
import { DebriefView } from "./views/Debrief.tsx";
import { PlanView } from "./views/Plan.tsx";
import { RoundView } from "./views/Round.tsx";
import { strings } from "./strings.ts";

/**
 * Asks for the microphone during a click, before a round starts, so the permission prompt never
 * interrupts an answer. The click also lets the page speak (browsers block audio until the user
 * interacts with the page).
 */
async function prepareAudio(): Promise<boolean> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const track of stream.getTracks()) track.stop();
    return true;
  } catch {
    window.alert(
      "Kobayashi needs the microphone for voice rounds. Allow it for this page and try again.",
    );
    return false;
  }
}

export function App() {
  const { state, receivedAt, connected, shutdown, error, send, onSpeak } = useServer();
  const speaker = useMemo(() => new Speaker(), []);
  const [view, setView] = useState<ViewName>("briefing");
  const [debriefRound, setDebriefRound] = useState<number | null>(null);

  // Follow the server whenever it asks for a view (a new seq); otherwise the tabs are the user's.
  const seq = state?.view.seq ?? 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: react to a new request (seq) only
  useEffect(() => {
    if (!state) return;
    setView(state.view.name);
    if (state.view.name === "debrief") setDebriefRound(state.view.round);
  }, [seq]);

  useEffect(() => onSpeak((text) => speaker.say(text)), [onSpeak, speaker]);

  // The round waiting for microphone permission: shown at once, before the server knows anything.
  const [micFor, setMicFor] = useState<number | null>(null);
  const startWith = useCallback(
    async (round: number, message: ClientMessage) => {
      setMicFor(round);
      const allowed = await prepareAudio();
      setMicFor(null);
      if (allowed) send(message);
    },
    [send],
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
  let body = null;
  if (view === "round" && current?.active) {
    body = (
      <RoundView
        active={current.active}
        modelState={state?.modelState ?? "working"}
        receivedAt={receivedAt}
        speaker={speaker}
        send={send}
      />
    );
  } else if (view === "debrief" && current && debriefRound !== null) {
    body = (
      <DebriefView
        current={current}
        round={debriefRound}
        send={send}
        onBack={() => setView("plan")}
        startWith={startWith}
        micFor={micFor}
      />
    );
  } else if ((view === "plan" || view === "round") && current) {
    body = (
      <PlanView
        current={current}
        modelState={state?.modelState ?? "working"}
        send={send}
        onOpenDebrief={openDebrief}
        startWith={startWith}
        micFor={micFor}
      />
    );
  } else {
    body = <BriefingView state={state} send={send} />;
  }

  return (
    <div className="app">
      {view !== "round" && (
        <Header
          state={state}
          connected={connected}
          view={view}
          debriefRound={debriefRound}
          onNavigate={setView}
          send={send}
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
      <div className="view" key={view}>
        {body}
      </div>
    </div>
  );
}
