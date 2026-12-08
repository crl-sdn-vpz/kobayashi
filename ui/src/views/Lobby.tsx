import type { ClientMessage, PlannedRound } from "@kobayashi/protocol";
import { useEffect, useRef, useState } from "react";
import { Kobi } from "../components/Kobi.tsx";
import { Overprint } from "../components/Overprint.tsx";
import { strings } from "../strings.ts";

const s = strings.lobby;
const BARS = 7;

type Mic = "asking" | "ready" | "denied";

/**
 * Before the clock starts: the microphone is asked for here, with a level meter to prove it works,
 * and the round is described. Starting is a click, so the page may also speak.
 */
export function LobbyView({
  round,
  planned,
  message,
  send,
  onCancel,
}: {
  round: number;
  planned: PlannedRound | null;
  message: ClientMessage;
  send: (message: ClientMessage) => void;
  onCancel: () => void;
}) {
  const [mic, setMic] = useState<Mic>("asking");
  const [attempt, setAttempt] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0));
  const stop = useRef<() => void>(() => {});

  // biome-ignore lint/correctness/useExhaustiveDependencies: ask again on each attempt
  useEffect(() => {
    let cancelled = false;
    let frame = 0;
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    stop.current = () => {
      cancelAnimationFrame(frame);
      for (const track of stream?.getTracks() ?? []) track.stop();
      // Start, then unmount, both stop it: close once.
      context?.close();
      context = null;
    };
    setMic("asking");
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((granted) => {
        stream = granted;
        if (cancelled) return stop.current();
        context = new AudioContext();
        const analyser = context.createAnalyser();
        analyser.fftSize = 64;
        context.createMediaStreamSource(granted).connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const draw = () => {
          analyser.getByteFrequencyData(data);
          setLevels(Array.from({ length: BARS }, (_, i) => (data[i + 1] ?? 0) / 255));
          frame = requestAnimationFrame(draw);
        };
        draw();
        setMic("ready");
      })
      .catch(() => {
        if (!cancelled) setMic("denied");
      });
    return () => {
      cancelled = true;
      stop.current();
    };
  }, [attempt]);

  const start = () => {
    stop.current();
    send(message);
    onCancel();
  };

  return (
    <main className="lobby">
      <div className="lobby-main">
        <button type="button" className="link-button" onClick={onCancel}>
          {s.back}
        </button>
        <Overprint>{s.title}</Overprint>
        <p className="lead">{s.lead}</p>
        <div className="meter paper deal" data-mic={mic} role="status" aria-live="polite">
          <div className="meter-bars" aria-hidden="true">
            {levels.map((level, i) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed bars
                key={i}
                style={{ transform: `scaleY(${Math.max(0.08, level)})` }}
                data-ink={i % 2 ? "pink" : "blue"}
              />
            ))}
          </div>
          <span className="meter-text">{s.mic[mic]}</span>
          {mic === "denied" && (
            <button type="button" className="btn small" onClick={() => setAttempt(attempt + 1)}>
              {s.retry}
            </button>
          )}
        </div>
      </div>
      <aside className="lobby-side">
        {planned && (
          <div className="expect paper deal" style={{ animationDelay: "0.15s" }}>
            <span className="ways-title">{s.expect(round)}</span>
            <b className="ink-title">{planned.title}</b>
            <ul>
              <li>{s.minutes(planned.minutes)}</li>
              {planned.type === "coding" && <li>{planned.stack ? s.runnable : s.reading}</li>}
              {planned.type === "whiteboard" && <li>{s.board}</li>}
              <li>{s.think}</li>
              <li>{s.evidence}</li>
            </ul>
          </div>
        )}
        <div className="lobby-kobi pop">
          <Kobi mood={mic === "ready" ? "listen" : "idle"} size={140} />
          <p className="bubble">{mic === "ready" ? s.kobiReady : s.kobiWaiting}</p>
        </div>
        <button type="button" className="btn primary" disabled={mic !== "ready"} onClick={start}>
          {s.start}
        </button>
      </aside>
    </main>
  );
}
