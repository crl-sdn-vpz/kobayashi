import type { PlannedRound } from "@kobayashi/protocol";
import { useEffect, useState } from "react";
import { Kobi } from "../components/Kobi.tsx";
import { clock } from "../format.ts";
import { strings } from "../strings.ts";

const s = strings.starting;

/** After this long, say the wait is unusual and where to look. */
const SLOW_SECONDS = 45;

/**
 * From the click on Start until the round opens: the round's page, still empty, under a card that
 * says what is happening. Nothing else is clickable, so the wait reads as progress.
 */
export function StartingView({
  round,
  planned,
  onHide,
}: {
  round: number;
  planned: PlannedRound | null;
  onHide: () => void;
}) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = performance.now();
    const tick = setInterval(
      () => setSeconds(Math.floor((performance.now() - started) / 1000)),
      1000,
    );
    return () => clearInterval(tick);
  }, []);
  const title = planned?.title ?? "";
  const header =
    planned?.type === "coding"
      ? strings.coding.header(round, title)
      : planned?.type === "whiteboard"
        ? strings.board.header(round, title)
        : strings.round.header(round, title);
  const work = planned ? s.work[planned.type] : undefined;

  return (
    <>
      <div className="topbar round-bar">
        <span className="label">{header}</span>
        {planned && (
          <span className="timer muted-timer" aria-hidden="true">
            {clock(planned.minutes * 60_000)}
          </span>
        )}
      </div>
      <main className="starting-view" aria-busy="true">
        <div className="starting-ghost" aria-hidden="true">
          <span />
          <span />
        </div>
        <div className="starting-card paper pop" role="status">
          <Kobi mood="think" size={120} />
          <h1 className="ink-title">{s.title(round)}</h1>
          <p>{s.lead}</p>
          {work && <p className="muted">{work}</p>}
          <p className="starting-wait">
            <span className="spinner" aria-hidden="true" />
            {s.waited(seconds)}
          </p>
          {seconds >= SLOW_SECONDS && <p className="hand">{s.slow}</p>}
          <button type="button" className="link-button" onClick={onHide}>
            {s.hide}
          </button>
        </div>
      </main>
    </>
  );
}
