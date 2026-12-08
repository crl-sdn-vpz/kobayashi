import {
  type ActiveRoundState,
  ANSWER_WINDOW_MS,
  type AppState,
  type ClientMessage,
  type TranscriptEntry,
} from "@kobayashi/protocol";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clock, duration, seconds } from "../format.ts";
import { AnswerWindow } from "../speech/answer-window.ts";
import { assembleAnswer, type Segment } from "../speech/answer.ts";
import { PushToTalk, type RecognitionMode, recognitionMode } from "../speech/recognition.ts";
import type { Speaker } from "../speech/speaker.ts";
import { strings } from "../strings.ts";

const s = strings.round;
/** After Space is released, the answer is sent unless the candidate keeps talking within this time. */
const SEND_AFTER_MS = 3000;

interface RoundProps {
  active: ActiveRoundState;
  modelState: AppState["modelState"];
  receivedAt: number;
  speaker: Speaker;
  send: (message: ClientMessage) => void;
}

function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = setInterval(() => setNow(performance.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function RoundView({ active, modelState, receivedAt, speaker, send }: RoundProps) {
  const now = useNow(250);
  const [mode, setMode] = useState<RecognitionMode | null>(null);
  const [speaking, setSpeaking] = useState(speaker.speaking);
  const [talking, setTalking] = useState(false);
  const [interim, setInterim] = useState("");
  const [sendAt, setSendAt] = useState<number | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const segments = useRef<Segment[]>([]);
  const vocabulary = active.vocabulary.join("\n");

  useEffect(() => {
    recognitionMode().then(setMode);
  }, []);
  // Set the moment the candidate confirms End round, before the server's state arrives.
  const [endSentAt, setEndSentAt] = useState<number | null>(null);
  const ending = active.ending || endSentAt !== null;
  const endingRef = useRef(ending);
  endingRef.current = ending;
  const answerWindow = useRef(new AnswerWindow(ANSWER_WINDOW_MS));
  const startDelay = useRef<number | null>(null);
  const transcriptRef = useRef(active.transcript);
  transcriptRef.current = active.transcript;
  const asideRef = useRef<HTMLElement>(null);

  // When the interviewer finishes speaking a question, the time to start answering begins.
  useEffect(
    () =>
      speaker.onChange((isSpeaking) => {
        setSpeaking(isSpeaking);
        const last = transcriptRef.current.at(-1);
        const asked =
          last?.speaker === "interviewer" &&
          (last.kind === "question" || last.kind === "follow_up");
        if (!isSpeaking && asked && segments.current.length === 0) {
          answerWindow.current.open(performance.now());
        }
      }),
    [speaker],
  );

  // Keep the newest line of the transcript in view.
  const lines = active.transcript.length;
  useEffect(() => {
    const aside = asideRef.current;
    if (lines > 0 && aside) aside.scrollTo({ top: aside.scrollHeight, behavior: "smooth" });
  }, [lines]);

  const ptt = useMemo(
    () =>
      mode && mode !== "none"
        ? new PushToTalk({
            mode,
            vocabulary: vocabulary ? vocabulary.split("\n") : [],
            onInterim: setInterim,
            onError: (code) =>
              setMicError(
                code === "not-allowed" ? s.micDenied : `Speech recognition error: ${code}`,
              ),
          })
        : null,
    [mode, vocabulary],
  );

  const sendNow = useCallback(() => {
    const answer = assembleAnswer(segments.current);
    segments.current = [];
    setSendAt(null);
    setInterim("");
    const delay = startDelay.current;
    startDelay.current = null;
    if (answer)
      send({ type: "answer", ...answer, ...(delay !== null ? { startDelayMs: delay } : {}) });
  }, [send]);

  const discard = useCallback(() => {
    segments.current = [];
    startDelay.current = null;
    setSendAt(null);
    setInterim("");
  }, []);

  const startTalking = useCallback(() => {
    if (endingRef.current || !ptt || ptt.active) return;
    speaker.cancel();
    const delay = answerWindow.current.start(performance.now());
    if (segments.current.length === 0 && delay !== null) startDelay.current = delay;
    setMicError(null);
    setSendAt(null);
    setTalking(true);
    ptt.start();
  }, [ptt, speaker]);

  const stopTalking = useCallback(async () => {
    if (!ptt?.active) return;
    setTalking(false);
    const segment = await ptt.stop();
    if (segment) segments.current.push(segment);
    setSendAt(performance.now() + SEND_AFTER_MS);
  }, [ptt]);

  useEffect(() => {
    const typing = (target: EventTarget | null) =>
      target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
    const down = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat) startTalking();
      } else if (e.key === "Enter" && segments.current.length > 0) {
        e.preventDefault();
        sendNow();
      } else if (e.key === "Escape" && segments.current.length > 0) {
        discard();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" && !typing(e.target)) {
        e.preventDefault();
        stopTalking();
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [startTalking, stopTalking, sendNow, discard]);

  useEffect(() => {
    if (sendAt !== null && !talking && now >= sendAt) sendNow();
  }, [now, sendAt, talking, sendNow]);

  useEffect(() => {
    if (!ending && active.pace === "realistic" && !talking && answerWindow.current.expired(now)) {
      send({ type: "no_start", afterMs: ANSWER_WINDOW_MS });
    }
  }, [now, talking, ending, active.pace, send]);
  const windowLeft =
    !ending && active.pace === "realistic" && !talking ? answerWindow.current.left(now) : null;

  // The clock stops when the round is ending: the server froze it, or the candidate just pressed End.
  const remaining = active.ending
    ? active.remainingMs
    : active.remainingMs - ((endSentAt ?? now) - receivedAt);
  const elapsed = active.minutes * 60_000 - remaining;
  const lastQuestion = [...active.transcript].reverse().find((t) => t.speaker === "interviewer");
  const presence = ending
    ? s.writingVerdict
    : speaking
      ? s.speaking
      : modelState === "listening"
        ? s.listening
        : s.thinking;

  return (
    <>
      <div className="topbar round-bar">
        <span className="label">{s.header(active.round, active.title)}</span>
        <div className="row" style={{ gap: 24 }}>
          <span className="label">{s.question(Math.max(1, active.questions))}</span>
          <span className="timer" role="timer" aria-label="Time left">
            {clock(remaining)}
          </span>
          <button
            type="button"
            className="btn"
            disabled={ending}
            onClick={() => {
              if (!window.confirm(s.endConfirm)) return;
              setEndSentAt(performance.now());
              send({ type: "end_round" });
            }}
          >
            {ending ? (
              <span className="working-line">
                <span className="spinner" aria-hidden="true" />
                {s.endingButton}
              </span>
            ) : (
              s.end
            )}
          </button>
        </div>
      </div>
      <div className="progress" aria-hidden="true">
        <div
          style={{
            width: `${Math.min(100, Math.max(0, (elapsed / (active.minutes * 60_000)) * 100))}%`,
          }}
        />
      </div>
      <main className="round">
        <section>
          <div className="stack" style={{ alignItems: "center", gap: 16 }}>
            <div className="presence" data-speaking={speaking}>
              <div>
                <span />
                <span />
                <span />
                <span />
                <span />
                <span />
              </div>
            </div>
            <span className="label red">{presence}</span>
          </div>
          <h1 className="question" aria-live="polite">
            {lastQuestion?.text ?? s.waitingFirst}
          </h1>
          {!ending && <p className="muted">{s.nextHint}</p>}
          {ending ? (
            <p className="ending-card" role="status">
              <span className="spinner" aria-hidden="true" />
              {s.endingCard}
            </p>
          ) : (
            <div className="stack" style={{ alignItems: "center", gap: 14 }}>
              <button
                type="button"
                className="mic"
                aria-label={s.holdButton}
                data-active={talking}
                disabled={!ptt}
                onPointerDown={startTalking}
                onPointerUp={stopTalking}
                onPointerLeave={stopTalking}
              >
                <svg
                  width="34"
                  height="34"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <rect x="9" y="3" width="6" height="11" rx="3" />
                  <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                </svg>
              </button>
              <span style={{ fontWeight: 600 }}>{talking ? s.talking : s.hold}</span>
              {windowLeft !== null && (
                <p className="window" role="timer" data-urgent={windowLeft <= 2_000}>
                  {s.window(Math.ceil(windowLeft / 1000))}
                  <span className="window-bar" aria-hidden="true">
                    <span style={{ width: `${(windowLeft / ANSWER_WINDOW_MS) * 100}%` }} />
                  </span>
                </p>
              )}
              <p className="interim">{interim}</p>
              {sendAt !== null && !talking && (
                <p className="pending" role="status">
                  {s.sendingIn(Math.max(0, Math.ceil((sendAt - now) / 1000)))}
                </p>
              )}
              {mode === "none" && <p className="errors">{s.noSpeech}</p>}
              {micError && <p className="errors">{micError}</p>}
              {lastQuestion && (
                <button
                  type="button"
                  className="btn"
                  style={{ color: "var(--muted)" }}
                  onClick={() => speaker.say(lastQuestion.text)}
                >
                  {s.repeat}
                </button>
              )}
            </div>
          )}
        </section>
        <aside aria-label={s.transcript} ref={asideRef}>
          <span className="label">{s.transcript}</span>
          {active.transcript.map((entry) => (
            <Entry key={`${entry.speaker}-${entry.elapsedMs}`} entry={entry} />
          ))}
          {mode && mode !== "none" && (
            <div className="privacy">{mode === "local" ? s.privacyLocal : s.privacyRemote}</div>
          )}
        </aside>
      </main>
    </>
  );
}

function Entry({ entry }: { entry: TranscriptEntry }) {
  if (entry.speaker === "note") {
    return (
      <div className="entry note">
        <span className="label red">
          {clock(entry.elapsedMs)} · {s.missed}
        </span>
      </div>
    );
  }
  const who = entry.speaker === "interviewer" ? s.interviewer : s.you;
  const parts = [who, clock(entry.elapsedMs)];
  if (entry.kind === "follow_up") parts.push(s.followUp);
  if (entry.startDelayMs !== undefined) parts.push(s.startedAfter(seconds(entry.startDelayMs)));
  if (entry.speakingMs) parts.push(duration(entry.speakingMs));
  return (
    <div className={`entry ${entry.speaker}`}>
      <span className={entry.speaker === "interviewer" ? "label red" : "label primary"}>
        {parts.join(" · ")}
      </span>
      <p>{entry.text}</p>
    </div>
  );
}
