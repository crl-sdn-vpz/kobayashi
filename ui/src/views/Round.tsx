import {
  type ActiveRoundState,
  ANSWER_WINDOW_MS,
  type AppState,
  type ClientMessage,
  type TranscriptEntry,
} from "@kobayashi/protocol";
import { useEffect, useRef, useState } from "react";
import { clock, duration, seconds } from "../format.ts";
import type { Speaker } from "../speech/speaker.ts";
import { useVoice, type Voice } from "../speech/useVoice.ts";
import { strings } from "../strings.ts";
import { BoardMain } from "./BoardRound.tsx";
import { CodingMain } from "./CodingRound.tsx";

const s = strings.round;

interface RoundProps {
  active: ActiveRoundState;
  modelState: AppState["modelState"];
  receivedAt: number;
  speaker: Speaker;
  send: (message: ClientMessage) => void;
}

export function RoundView({ active, modelState, receivedAt, speaker, send }: RoundProps) {
  // Set the moment the candidate confirms End round, before the server's state arrives.
  const [endSentAt, setEndSentAt] = useState<number | null>(null);
  const ending = active.ending || endSentAt !== null;
  const coding = active.type === "coding" ? active.coding : null;
  const board = active.type === "whiteboard" ? active.board : null;
  const work = coding ?? board;
  // A coding checkpoint waiting for the candidate's explanation: the next answer becomes it.
  const compose = useRef<Parameters<typeof useVoice>[0]["compose"]>(undefined);
  const voice = useVoice({
    active,
    speaker,
    send,
    ending,
    compose: (answer, delay) =>
      compose.current
        ? compose.current(answer, delay)
        : { type: "answer", ...answer, ...(delay !== null ? { startDelayMs: delay } : {}) },
  });

  // The clock stops when the round is ending: the server froze it, or the candidate just pressed End.
  const remaining = active.ending
    ? active.remainingMs
    : active.remainingMs - ((endSentAt ?? voice.now) - receivedAt);
  const elapsed = active.minutes * 60_000 - remaining;
  const presence = ending
    ? s.writingVerdict
    : voice.speaking
      ? s.speaking
      : modelState === "listening"
        ? s.listening
        : s.thinking;

  return (
    <>
      <div className="topbar round-bar">
        <span className="label">
          {coding
            ? strings.coding.header(active.round, active.title)
            : board
              ? strings.board.header(active.round, active.title)
              : s.header(active.round, active.title)}
        </span>
        <div className="row" style={{ gap: 24 }}>
          <span className="label">
            {work
              ? strings.coding.checkpoints(work.checkpoints)
              : s.question(Math.max(1, active.questions))}
          </span>
          <span className="timer" role="timer" aria-label="Time left">
            {clock(remaining)}
          </span>
          <button
            type="button"
            className="btn"
            disabled={ending}
            onClick={() => {
              const confirmText = coding
                ? strings.coding.endConfirm
                : board
                  ? strings.board.endConfirm
                  : s.endConfirm;
              if (!window.confirm(confirmText)) return;
              setEndSentAt(performance.now());
              send({ type: "end_round" });
            }}
          >
            {ending ? (
              <span className="working-line">
                <span className="spinner" aria-hidden="true" />
                {s.endingButton}
              </span>
            ) : work ? (
              strings.coding.end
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
      {coding ? (
        <CodingMain
          active={active}
          coding={coding}
          receivedAt={receivedAt}
          voice={voice}
          presence={presence}
          ending={ending}
          send={send}
          setCompose={(fn) => {
            compose.current = fn;
          }}
        />
      ) : board ? (
        <BoardMain
          active={active}
          board={board}
          receivedAt={receivedAt}
          voice={voice}
          presence={presence}
          ending={ending}
          send={send}
          setCompose={(fn) => {
            compose.current = fn;
          }}
        />
      ) : (
        <VoiceMain
          active={active}
          voice={voice}
          presence={presence}
          ending={ending}
          speaker={speaker}
        />
      )}
    </>
  );
}

function VoiceMain({
  active,
  voice,
  presence,
  ending,
  speaker,
}: {
  active: ActiveRoundState;
  voice: Voice;
  presence: string;
  ending: boolean;
  speaker: Speaker;
}) {
  const { mode, speaking, talking, interim, sendAt, micError, windowLeft, now } = voice;
  const lastQuestion = [...active.transcript].reverse().find((t) => t.speaker === "interviewer");
  return (
    <main className="round">
      <section>
        <div className="stack" style={{ alignItems: "center", gap: 16 }}>
          <Presence speaking={speaking} />
          <span className="label red">{presence}</span>
        </div>
        <h1 className="question" aria-live="polite">
          {lastQuestion?.text ?? s.waitingFirst}
        </h1>
        {!ending && <p className="muted">{s.nextHint}</p>}
        {ending ? (
          <EndingCard />
        ) : (
          <div className="stack" style={{ alignItems: "center", gap: 14 }}>
            <MicButton voice={voice} />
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
      <Transcript active={active} mode={mode} />
    </main>
  );
}

export function Presence({ speaking, small }: { speaking: boolean; small?: boolean }) {
  return (
    <div className={small ? "presence small" : "presence"} data-speaking={speaking}>
      <div>
        <span />
        <span />
        <span />
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

export function EndingCard() {
  return (
    <p className="ending-card" role="status">
      <span className="spinner" aria-hidden="true" />
      {s.endingCard}
    </p>
  );
}

export function MicButton({ voice, small }: { voice: Voice; small?: boolean }) {
  return (
    <button
      type="button"
      className={small ? "mic small" : "mic"}
      aria-label={s.holdButton}
      data-active={voice.talking}
      disabled={!voice.ptt}
      onPointerDown={voice.startTalking}
      onPointerUp={voice.stopTalking}
      onPointerLeave={voice.stopTalking}
    >
      <svg
        width={small ? 24 : 34}
        height={small ? 24 : 34}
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
  );
}

/** The transcript panel; keeps the newest line in view. */
export function Transcript({
  active,
  mode,
  children,
}: {
  active: ActiveRoundState;
  mode: Voice["mode"];
  children?: React.ReactNode;
}) {
  const asideRef = useRef<HTMLElement>(null);
  const lines = active.transcript.length;
  useEffect(() => {
    const aside = asideRef.current;
    if (lines > 0 && aside) aside.scrollTo({ top: aside.scrollHeight, behavior: "smooth" });
  }, [lines]);
  return (
    <aside aria-label={s.transcript} ref={asideRef}>
      {children}
      <span className="label">{s.transcript}</span>
      {active.transcript.map((entry) => (
        <Entry key={`${entry.speaker}-${entry.elapsedMs}`} entry={entry} />
      ))}
      {mode && mode !== "none" && (
        <div className="privacy">{mode === "local" ? s.privacyLocal : s.privacyRemote}</div>
      )}
    </aside>
  );
}

function Entry({ entry }: { entry: TranscriptEntry }) {
  if (entry.speaker === "note") {
    return (
      <div className="entry note">
        <span className="label red">
          {clock(entry.elapsedMs)} · {entry.text}
        </span>
      </div>
    );
  }
  const who = entry.speaker === "interviewer" ? s.interviewer : s.you;
  const parts = [who, clock(entry.elapsedMs)];
  if (entry.kind === "follow_up") parts.push(s.followUp);
  if (entry.checkpoint !== undefined) parts.push(strings.coding.checkpointLabel(entry.checkpoint));
  if (entry.region !== undefined) parts.push(strings.board.regionLabel(entry.region));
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
